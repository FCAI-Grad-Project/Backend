import { ForbiddenError, NotFoundError } from "../../errors/app.error";
import type {
  AddBodyMeasurementsType,
  AddIngredientEntryBodyType,
  AddMealEntryBodyType,
  UpdateBodyMeasurementsType,
  UpdateIngredientEntryBodyType,
  UpdateMealEntryBodyType,
} from "../../models/DTOs/log.types";
import {
  calcCaloriesFromMacros,
  computeBodyMeasurements,
  deriveAge,
} from "../../utils/equations";
import type { ILogRepository, DateRangeFilter } from "../../repositories/interfaces/ILogRepository";
import type { IGoalAdaptationFn } from "../../repositories/interfaces/IAdaptationRepository";
import type { IStorageService } from "../../interfaces/IStorageService";
import { MEAL_BUCKET } from "../../lib/s3";
import { buildMeta } from "../../utils/paginate";
import { resolveGrams, resolveGramsById, macrosForGrams } from "../../utils/nutrition";

export class LogService {
  constructor(
    private repo: ILogRepository,
    private storage: IStorageService,
    private adaptGoals: IGoalAdaptationFn,
  ) {}

  // Replace a logged meal entry's nested `meal.image_key` with a
  // ready-to-render `meal.image_url`.
  private async transformMealEntry(entry: any) {
    if (!entry?.meal) return entry;
    return { ...entry, meal: await this.storage.addImageURL(entry.meal, MEAL_BUCKET) };
  }

  // Replace each logged ingredient's `image_key`/`emoji` with a single
  // ready-to-render `image_url`: presigned URL when an image exists, else the
  // emoji string (or null).
  private async transformLog<T extends { ingredients?: any[]; meals?: any[] }>(
    log: T,
  ): Promise<T> {
    if (!log) return log;
    const meals = log.meals
      ? await Promise.all(log.meals.map((m) => this.transformMealEntry(m)))
      : log.meals;
    const ingredients = log.ingredients
      ? await Promise.all(
          log.ingredients.map(async (entry) => {
            const { image_key, emoji, ...rest } = entry.ingredient ?? {};
            const image_url = image_key
              ? await this.storage.getPresignedUrl(image_key, MEAL_BUCKET)
              : (emoji ?? null);
            return { ...entry, ingredient: { ...rest, image_url } };
          }),
        )
      : log.ingredients;
    return { ...log, meals, ingredients };
  }

  async get_log_from_to(
    user_id: string,
    page: number,
    limit: number,
    start_date: string | undefined,
    end_date: string | undefined,
  ) {
    const filter: DateRangeFilter = {
      start: start_date ? new Date(start_date) : undefined,
      end: end_date ? new Date(end_date) : undefined,
    };
    const [logs, total] = await Promise.all([
      this.repo.findLogs(user_id, filter, (page - 1) * limit, limit),
      this.repo.countLogs(user_id, filter),
    ]);
    return {
      data: await Promise.all(logs.map((l) => this.transformLog(l))),
      meta: buildMeta(page, limit, total),
    };
  }

  async get_log(user_id: string, date: string) {
    const log = await this.repo.findLog(user_id, new Date(date));
    if (!log)
      throw new NotFoundError(`no log for user ${user_id} with date ${date}`);
    return this.transformLog(log);
  }

  async add_meal_to_log(
    user_id: string,
    date: string,
    meal_entry: AddMealEntryBodyType,
  ) {
    const meal = await this.repo.findMealById(meal_entry.meal_id);
    if (!meal) throw new NotFoundError("Meal not found");

    const p = meal_entry.portion_multiplier;
    const delta = {
      total_calories: calcCaloriesFromMacros(meal) * p,
      total_protein: meal.protein_grams * p,
      total_carbs: meal.carb_grams * p,
      total_fat: meal.fat_grams * p,
    };

    const entry = await this.repo.addMealToLog(
      user_id,
      new Date(date),
      {
        meal_id: meal_entry.meal_id,
        meal_type: meal_entry.meal_type,
        portion_multiplier: p,
      },
      delta,
    );

    this.adaptGoals(user_id).catch(() => {});
    return this.transformMealEntry(entry);
  }

  async edit_meal_log(
    user_id: string,
    date: string,
    meal_log_id: string,
    meal_entry: UpdateMealEntryBodyType,
  ) {
    const existing = await this.repo.findMealLogEntry(meal_log_id);
    if (!existing) throw new NotFoundError("Meal log entry not found");
    if (existing.daily_log.user_id !== user_id)
      throw new ForbiddenError("Forbidden");

    const old_p = existing.portion_multiplier;
    const new_p = meal_entry.portion_multiplier ?? old_p;
    const { protein_grams, carb_grams, fat_grams } = existing.meal!;

    const old_cal =
      calcCaloriesFromMacros({ protein_grams, carb_grams, fat_grams }) * old_p;
    const new_cal =
      calcCaloriesFromMacros({ protein_grams, carb_grams, fat_grams }) * new_p;

    const delta = {
      total_calories: new_cal - old_cal,
      total_protein: protein_grams * (new_p - old_p),
      total_carbs: carb_grams * (new_p - old_p),
      total_fat: fat_grams * (new_p - old_p),
    };

    const updated = await this.repo.updateMealLogEntry(
      user_id,
      new Date(date),
      meal_log_id,
      {
        meal_type: meal_entry.meal_type,
        portion_multiplier: meal_entry.portion_multiplier,
        image_key: meal_entry.image_key,
      },
      delta,
    );
    return this.transformMealEntry(updated);
  }

  async delete_meal_log(user_id: string, date: string, meal_log_id: string) {
    const existing = await this.repo.findMealLogEntry(meal_log_id);
    if (!existing) throw new NotFoundError("Meal log entry not found");
    if (existing.daily_log.user_id !== user_id)
      throw new ForbiddenError("Forbidden");

    const p = existing.portion_multiplier;
    const delta = existing.meal
      ? {
          total_calories: calcCaloriesFromMacros(existing.meal) * p,
          total_protein: existing.meal.protein_grams * p,
          total_carbs: existing.meal.carb_grams * p,
          total_fat: existing.meal.fat_grams * p,
        }
      : { total_calories: 0, total_protein: 0, total_carbs: 0, total_fat: 0 };

    await this.repo.deleteMealLogEntry(
      user_id,
      new Date(date),
      meal_log_id,
      delta,
    );
  }

  async add_ingredient_to_log(
    user_id: string,
    date: string,
    ingredient_entry: AddIngredientEntryBodyType,
  ) {
    const ingredient = await this.repo.findIngredientById(
      ingredient_entry.ingredient_id,
    );
    if (!ingredient) throw new NotFoundError("Ingredient not found");

    let grams: number;
    let unit: string;
    if (ingredient_entry.portion_id) {
      const resolved = resolveGramsById(
        ingredient_entry.quantity,
        ingredient_entry.portion_id,
        ingredient,
      );
      grams = resolved.grams;
      unit = resolved.unit;
    } else {
      unit = ingredient_entry.unit!;
      grams = resolveGrams(ingredient_entry.quantity, unit, ingredient);
    }

    const macros = macrosForGrams(ingredient, grams);
    const delta = {
      total_calories: macros.calories,
      total_protein: macros.protein,
      total_carbs: macros.carbs,
      total_fat: macros.fat,
    };

    const entry = await this.repo.addIngredientToLog(
      user_id,
      new Date(date),
      {
        ingredient_id: ingredient_entry.ingredient_id,
        type: ingredient_entry.type,
        quantity: ingredient_entry.quantity,
        unit,
      },
      delta,
    );

    this.adaptGoals(user_id).catch(() => {});
    return entry;
  }

  async edit_ingredient_log(
    user_id: string,
    date: string,
    ingredient_log_id: string,
    ingredient_entry: UpdateIngredientEntryBodyType,
  ) {
    const existing = await this.repo.findIngredientLogEntry(ingredient_log_id);
    if (!existing) throw new NotFoundError("Ingredient log entry not found");
    if (existing.daily_log.user_id !== user_id)
      throw new ForbiddenError("Forbidden");

    const ing = existing.ingredient!;
    const old_grams = resolveGrams(existing.quantity, existing.unit, ing);
    const new_quantity = ingredient_entry.quantity ?? existing.quantity;
    const new_type = ingredient_entry.type ?? existing.type;

    let new_unit: string;
    let new_grams: number;
    if (ingredient_entry.portion_id) {
      const resolved = resolveGramsById(new_quantity, ingredient_entry.portion_id, ing);
      new_unit = resolved.unit;
      new_grams = resolved.grams;
    } else {
      new_unit = ingredient_entry.unit ?? existing.unit;
      new_grams = resolveGrams(new_quantity, new_unit, ing);
    }

    const oldMacros = macrosForGrams(ing, old_grams);
    const newMacros = macrosForGrams(ing, new_grams);
    const delta = {
      total_calories: newMacros.calories - oldMacros.calories,
      total_protein: newMacros.protein - oldMacros.protein,
      total_carbs: newMacros.carbs - oldMacros.carbs,
      total_fat: newMacros.fat - oldMacros.fat,
    };

    return this.repo.updateIngredientLogEntry(
      user_id,
      new Date(date),
      ingredient_log_id,
      { quantity: new_quantity, unit: new_unit, type: new_type, image_key: ingredient_entry.image_key },
      delta,
    );
  }

  async delete_ingredient_log(
    user_id: string,
    date: string,
    ingredient_log_id: string,
  ) {
    const existing = await this.repo.findIngredientLogEntry(ingredient_log_id);
    if (!existing) throw new NotFoundError("Ingredient log entry not found");
    if (existing.daily_log.user_id !== user_id)
      throw new ForbiddenError("Forbidden");

    const ing = existing.ingredient;
    const delta = ing
      ? (() => {
          const grams = resolveGrams(existing.quantity, existing.unit, ing);
          const macros = macrosForGrams(ing, grams);
          return {
            total_calories: macros.calories,
            total_protein: macros.protein,
            total_carbs: macros.carbs,
            total_fat: macros.fat,
          };
        })()
      : { total_calories: 0, total_protein: 0, total_carbs: 0, total_fat: 0 };

    await this.repo.deleteIngredientLogEntry(
      user_id,
      new Date(date),
      ingredient_log_id,
      delta,
    );
  }

  async get_measurements_from_to(
    user_id: string,
    page: number,
    limit: number,
    start_date: string | undefined,
    end_date: string | undefined,
  ) {
    const filter: DateRangeFilter = {
      start: start_date ? new Date(start_date) : undefined,
      end: end_date ? new Date(end_date) : undefined,
    };

    const [data, total] = await Promise.all([
      this.repo.findMeasurements(user_id, filter, (page - 1) * limit, limit),
      this.repo.countMeasurements(user_id, filter),
    ]);

    return {
      data,
      meta: buildMeta(page, limit, total),
    };
  }

  async add_body_measurement(
    user_id: string,
    date: string,
    body: AddBodyMeasurementsType,
  ) {
    const recorded_at = body.recorded_at
      ? new Date(body.recorded_at)
      : new Date(date);

    const profile = await this.repo.getUserProfile(user_id);
    if (!profile) throw new NotFoundError(`user ${user_id} has no profile`);

    const height_cm = body.height_cm ?? profile.height ?? undefined;
    const waist_cm = body.waist_cm ?? profile.waist_cm ?? undefined;

    const derived = computeBodyMeasurements({
      weight_kg: body.weight_kg,
      height_cm,
      age_years: deriveAge(profile.date_of_birth),
      gender: profile.gender,
      activity_level: profile.activity_level,
      waist_cm,
    });

    const latest = await this.repo.findLatestMeasurement(user_id);
    const is_most_recent =
      !latest || recorded_at >= new Date(latest.recorded_at);

    const measurement = await this.repo.upsertMeasurement(
      user_id,
      recorded_at,
      new Date(date),
      {
        weight_kg: body.weight_kg,
        height_cm,
        waist_cm,
        derived: derived as unknown as Record<string, number | null>,
        is_most_recent,
      },
    );

    this.adaptGoals(user_id).catch(() => {});
    return measurement;
  }

  async edit_body_measurement(
    user_id: string,
    entryId: string,
    body: UpdateBodyMeasurementsType,
  ) {
    const existing = await this.repo.findMeasurementById(entryId);
    if (!existing) throw new NotFoundError("Body measurement not found");
    if (existing.user_id !== user_id)
      throw new ForbiddenError("Forbidden");

    const profile = await this.repo.getUserProfile(user_id);
    if (!profile) throw new NotFoundError("Profile not found");

    const weight_kg = body.weight_kg ?? existing.weight_kg;
    const height_cm = body.height_cm ?? existing.height_cm;
    const waist_cm = body.waist_cm ?? existing.waist_cm ?? undefined;

    const derived = computeBodyMeasurements({
      weight_kg,
      height_cm,
      age_years: deriveAge(profile.date_of_birth),
      gender: profile.gender,
      activity_level: profile.activity_level,
      waist_cm,
    });

    const latest = await this.repo.findMeasurementById(entryId);
    const most_recent = await this.repo.findLatestMeasurement(user_id);
    const is_most_recent =
      most_recent !== null &&
      new Date(most_recent.recorded_at).getTime() ===
        new Date(existing.recorded_at).getTime();

    return this.repo.updateMeasurement(entryId, {
      weight_kg,
      height_cm,
      waist_cm,
      derived: derived as unknown as Record<string, number | null>,
      is_most_recent,
      user_id,
    });
  }

  async delete_body_measurement(user_id: string, entryId: string) {
    const existing = await this.repo.findMeasurementById(entryId);
    if (!existing) throw new NotFoundError("Body measurement not found");
    if (existing.user_id !== user_id)
      throw new ForbiddenError("Forbidden");

    const [mostRecent, newLatest] = await Promise.all([
      this.repo.findLatestMeasurement(user_id),
      this.repo.findLatestMeasurementExcluding(user_id, entryId),
    ]);

    const is_most_recent =
      mostRecent !== null &&
      new Date(mostRecent.recorded_at).getTime() ===
        new Date(existing.recorded_at).getTime();

    await this.repo.deleteMeasurement(
      user_id,
      entryId,
      is_most_recent ? newLatest : null,
    );
  }

  async add_water_cup(user_id: string, date: string, cup_size_ml: number) {
    return this.repo.upsertWater(user_id, new Date(date), cup_size_ml);
  }

  async get_water(user_id: string, date: string) {
    const log = await this.repo.getWater(user_id, new Date(date));
    return { water_ml: log?.water_ml ?? 0 };
  }

  async delete_water(user_id: string, date: string, cup_size_ml: number) {
    const log = await this.repo.getWater(user_id, new Date(date));
    if (!log) return { water_ml: 0 };
    const new_water = Math.max(0, (log.water_ml ?? 0) - cup_size_ml);
    return this.repo.updateWater(user_id, new Date(date), new_water);
  }

  async set_cover_image(user_id: string, date: string, meal_type: string, image_key: string | null) {
    await this.repo.setCoverImage(user_id, new Date(date), meal_type, image_key);
  }
}
