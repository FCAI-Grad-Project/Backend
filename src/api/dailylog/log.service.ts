import { StatusCodes } from "http-status-codes";
import { AppError, NotFoundError } from "../../errors/app.error";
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
import type { Prisma } from "@prisma/client";
import type { PrismaLogRepository } from "../../repositories/prisma/PrismaLogRepository";
import type { IGoalAdaptationFn } from "../../repositories/interfaces/IAdaptationRepository";

export class LogService {
  constructor(
    private repo: PrismaLogRepository,
    private adaptGoals: IGoalAdaptationFn,
  ) {}

  async get_log_from_to(
    user_id: string,
    page: number,
    limit: number,
    start_date: string | undefined,
    end_date: string | undefined,
  ) {
    const dateWhere: Prisma.DailyLogWhereInput = {
      date: {
        ...(start_date && { gte: new Date(start_date) }),
        ...(end_date && { lte: new Date(end_date) }),
      },
    };
    const [logs, total] = await Promise.all([
      this.repo.findLogs(user_id, dateWhere, (page - 1) * limit, limit),
      this.repo.countLogs(user_id, dateWhere),
    ]);
    return {
      data: logs,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
        has_next: page * limit < total,
        has_prev: page > 1,
      },
    };
  }

  async get_log(user_id: string, date: string) {
    const log = await this.repo.findLog(user_id, new Date(date));
    if (!log)
      throw new NotFoundError(`no log for user ${user_id} with date ${date}`);
    return log;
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
    return entry;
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
      throw new AppError("Forbidden", StatusCodes.FORBIDDEN);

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

    return this.repo.updateMealLogEntry(
      user_id,
      new Date(date),
      meal_log_id,
      {
        meal_type: meal_entry.meal_type,
        portion_multiplier: meal_entry.portion_multiplier,
      },
      delta,
    );
  }

  async delete_meal_log(user_id: string, date: string, meal_log_id: string) {
    const existing = await this.repo.findMealLogEntry(meal_log_id);
    if (!existing) throw new NotFoundError("Meal log entry not found");
    if (existing.daily_log.user_id !== user_id)
      throw new AppError("Forbidden", StatusCodes.FORBIDDEN);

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

    const grams =
      ingredient_entry.unit === "g"
        ? ingredient_entry.quantity
        : ingredient_entry.quantity * ingredient.base_unit_weight;

    const factor = grams / 100;
    const delta = {
      total_calories: ingredient.calories_per_100g * factor,
      total_protein: ingredient.protein_per_100g * factor,
      total_carbs: ingredient.carbs_per_100g * factor,
      total_fat: ingredient.fat_per_100g * factor,
    };

    const entry = await this.repo.addIngredientToLog(
      user_id,
      new Date(date),
      {
        ingredient_id: ingredient_entry.ingredient_id,
        type: ingredient_entry.type,
        quantity: ingredient_entry.quantity,
        unit: ingredient_entry.unit,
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
      throw new AppError("Forbidden", StatusCodes.FORBIDDEN);

    const ing = existing.ingredient!;
    const old_grams =
      existing.unit === "g"
        ? existing.quantity
        : existing.quantity * ing.base_unit_weight;
    const new_quantity = ingredient_entry.quantity ?? existing.quantity;
    const new_unit = ingredient_entry.unit ?? existing.unit;
    const new_type = ingredient_entry.type ?? existing.type;
    const new_grams =
      new_unit === "g" ? new_quantity : new_quantity * ing.base_unit_weight;

    const delta = {
      total_calories: (ing.calories_per_100g * (new_grams - old_grams)) / 100,
      total_protein: (ing.protein_per_100g * (new_grams - old_grams)) / 100,
      total_carbs: (ing.carbs_per_100g * (new_grams - old_grams)) / 100,
      total_fat: (ing.fat_per_100g * (new_grams - old_grams)) / 100,
    };

    return this.repo.updateIngredientLogEntry(
      user_id,
      new Date(date),
      ingredient_log_id,
      { quantity: new_quantity, unit: new_unit, type: new_type },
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
      throw new AppError("Forbidden", StatusCodes.FORBIDDEN);

    const ing = existing.ingredient;
    const delta = ing
      ? (() => {
          const grams =
            existing.unit === "g"
              ? existing.quantity
              : existing.quantity * ing.base_unit_weight;
          const factor = grams / 100;
          return {
            total_calories: ing.calories_per_100g * factor,
            total_protein: ing.protein_per_100g * factor,
            total_carbs: ing.carbs_per_100g * factor,
            total_fat: ing.fat_per_100g * factor,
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
    const where: Prisma.BodyMeasurementWhereInput = {
      ...(start_date || end_date
        ? {
            recorded_at: {
              ...(start_date ? { gte: new Date(start_date) } : {}),
              ...(end_date ? { lte: new Date(end_date) } : {}),
            },
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      this.repo.findMeasurements(user_id, where, (page - 1) * limit, limit),
      this.repo.countMeasurements({ ...where, user_id }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
        has_next: page * limit < total,
        has_prev: page > 1,
      },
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
      throw new AppError("Forbidden", StatusCodes.FORBIDDEN);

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
      throw new AppError("Forbidden", StatusCodes.FORBIDDEN);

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
}
