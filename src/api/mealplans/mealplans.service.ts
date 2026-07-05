import { MealType } from "@prisma/client";
import { StatusCodes } from "http-status-codes";
import { AppError, NotFoundError } from "../../errors/app.error";
import { MACRO_RATIOS_PUBLIC } from "../goals/goal.helper";
import type { IMealPlanRepository } from "../../repositories/interfaces/IMealPlanRepository";
import type { IStorageService } from "../../interfaces/IStorageService";
import { MEAL_BUCKET } from "../../lib/s3";
import type {
  AddMealToPlanInput,
  CreateMealPlanInput,
  MealEntryResp,
  UpdateMealPlanInput,
  UpdatePlanMealInput,
} from "../../models/DTOs/mealplan.types";

function groupMealsByDate<T extends { planned_date: Date }>(meals: T[]): { date: string; meals: T[] }[] {
  const map = new Map<string, T[]>();
  for (const entry of meals) {
    const key = entry.planned_date.toISOString().slice(0, 10);
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(entry);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, meals]) => ({ date, meals }));
}

const PREP_TIME_CAP: Record<string, number | null> = {
  BEGINNER:     30,
  INTERMEDIATE: 60,
  ADVANCED:     null,
};

export class MealPlanService {
  constructor(
    private repo: IMealPlanRepository,
    private storage: IStorageService,
  ) {}

  private async transformEntry(entry: MealEntryResp) {
    return { ...entry, meal: await this.storage.addImageURL(entry.meal, MEAL_BUCKET) };
  }

  private transformEntries(entries: MealEntryResp[]) {
    return Promise.all(entries.map((e) => this.transformEntry(e)));
  }

  // --- Plan CRUD -----------------------------------------------------------

  async create_plan(user_id: string, data: CreateMealPlanInput) {
    const overlap = await this.repo.findOverlapping(
      user_id,
      new Date(data.start_date),
      new Date(data.end_date),
    );
    if (overlap) {
      throw new AppError(
        `Date range overlaps with an existing plan (${overlap.start_date.toISOString().slice(0, 10)} – ${overlap.end_date.toISOString().slice(0, 10)})`,
        StatusCodes.CONFLICT,
      );
    }
    return this.repo.create(user_id, data);
  }

  async get_plans(user_id: string, page: number, limit: number) {
    const { data, total } = await this.repo.findMany(user_id, page, limit);
    return {
      data,
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  async get_plan_by_id(user_id: string, plan_id: string) {
    const plan = await this.repo.findById(plan_id);
    if (!plan || plan.user_id !== user_id)
      throw new NotFoundError("Meal plan not found");
    const { user_id: _, meals, ...planData } = plan;
    const transformed = await this.transformEntries(meals);
    return { ...planData, meals: transformed, days: groupMealsByDate(transformed) };
  }

  async update_plan(
    user_id: string,
    plan_id: string,
    data: UpdateMealPlanInput,
  ) {
    const plan = await this.repo.findRaw(plan_id);
    if (!plan || plan.user_id !== user_id)
      throw new NotFoundError("Meal plan not found");

    const new_start = data.start_date
      ? new Date(data.start_date)
      : plan.start_date;
    const new_end = data.end_date ? new Date(data.end_date) : plan.end_date;

    const out_of_range = await this.repo.countEntriesOutOfRange(
      plan_id,
      new_start,
      new_end,
    );
    if (out_of_range > 0) {
      throw new AppError(
        "Cannot shrink date range: some planned meals fall outside the new range",
        StatusCodes.BAD_REQUEST,
      );
    }

    const overlap = await this.repo.findOverlapping(user_id, new_start, new_end, plan_id);
    if (overlap) {
      throw new AppError(
        `Date range overlaps with an existing plan (${overlap.start_date.toISOString().slice(0, 10)} – ${overlap.end_date.toISOString().slice(0, 10)})`,
        StatusCodes.CONFLICT,
      );
    }

    return this.repo.update(plan_id, data, plan.start_date, plan.end_date);
  }

  async delete_plan(user_id: string, plan_id: string) {
    const plan = await this.repo.findRaw(plan_id);
    if (!plan || plan.user_id !== user_id)
      throw new NotFoundError("Meal plan not found");
    await this.repo.delete(plan_id);
  }

  // --- Meal Entries ---------------------------------------------------------

  async add_meal_to_plan(
    user_id: string,
    plan_id: string,
    data: AddMealToPlanInput,
  ) {
    const plan = await this.repo.findRaw(plan_id);
    if (!plan || plan.user_id !== user_id)
      throw new NotFoundError("Meal plan not found");

    const planned = new Date(data.planned_date);
    const start = new Date(plan.start_date.toISOString().slice(0, 10));
    const end = new Date(plan.end_date.toISOString().slice(0, 10));
    if (planned < start || planned > end) {
      throw new AppError(
        "planned_date must be within the plan's date range",
        StatusCodes.BAD_REQUEST,
      );
    }

    const exists = await this.repo.mealExists(data.meal_id);
    if (!exists) throw new NotFoundError("Meal not found");

    const entry = await this.repo.addMeal(plan_id, data);
    return this.transformEntry(entry);
  }

  async update_plan_meal(
    user_id: string,
    plan_id: string,
    entry_id: string,
    data: UpdatePlanMealInput,
  ) {
    const entry = await this.repo.findEntry(entry_id);
    if (
      !entry ||
      entry.meal_plan_id !== plan_id ||
      entry.meal_plan.user_id !== user_id
    ) {
      throw new NotFoundError("Meal plan entry not found");
    }

    if (data.planned_date) {
      const planned = new Date(data.planned_date);
      const start = new Date(
        entry.meal_plan.start_date.toISOString().slice(0, 10),
      );
      const end = new Date(entry.meal_plan.end_date.toISOString().slice(0, 10));
      if (planned < start || planned > end) {
        throw new AppError(
          "planned_date must be within the plan's date range",
          StatusCodes.BAD_REQUEST,
        );
      }
    }

    const updated = await this.repo.updateMeal(entry_id, data);
    return this.transformEntry(updated);
  }

  async remove_meal_from_plan(
    user_id: string,
    plan_id: string,
    entry_id: string,
  ) {
    const entry = await this.repo.findEntry(entry_id);
    if (
      !entry ||
      entry.meal_plan_id !== plan_id ||
      entry.meal_plan.user_id !== user_id
    ) {
      throw new NotFoundError("Meal plan entry not found");
    }
    await this.repo.removeMeal(entry_id);
  }

  // --- Rule-based suggestions -----------------------------------------------

  async suggest_meals_for_plan(user_id: string, plan_id: string) {
    const plan = await this.repo.findById(plan_id);
    if (!plan || plan.user_id !== user_id)
      throw new NotFoundError("Meal plan not found");

    const [disliked_ids, allergen_ids, goal_ctx] = await Promise.all([
      this.repo.findDislikedIngredients(user_id),
      this.repo.findUserAllergyIngredientIds(user_id),
      this.repo.findUserGoalContext(user_id),
    ]);

    const daily_calories  = goal_ctx?.daily_calorie_target ?? 2000;
    const dietary_type    = goal_ctx?.dietary_type ?? "BALANCED";
    const cooking_skill   = goal_ctx?.cooking_skill ?? "INTERMEDIATE";
    const max_prep        = PREP_TIME_CAP[cooking_skill] ?? null;

    // Merge exclusion lists (allergen IDs take priority, dedup via Set)
    const excluded_ids = [...new Set([...disliked_ids, ...allergen_ids])];

    // Macro targets per slot based on dietary type
    const ratios       = MACRO_RATIOS_PUBLIC[dietary_type as keyof typeof MACRO_RATIOS_PUBLIC]
                         ?? MACRO_RATIOS_PUBLIC["BALANCED"];
    const slot_cal     = daily_calories / 4;
    const slot_protein = (slot_cal * ratios.protein) / 100 / 4;
    const slot_carbs   = (slot_cal * ratios.carbs)   / 100 / 4;
    const slot_fat     = (slot_cal * ratios.fat)     / 100 / 9;

    // Build filled-slot set and day list
    const filled = new Set(
      plan.meals.map(
        (m) => `${m.planned_date.toISOString().slice(0, 10)}|${m.meal_type}`,
      ),
    );

    const days: string[] = [];
    const cursor = new Date(plan.start_date);
    const end    = new Date(plan.end_date);
    while (cursor <= end) {
      days.push(cursor.toISOString().slice(0, 10));
      cursor.setDate(cursor.getDate() + 1);
    }

    const all_types: MealType[] = ["BREAKFAST", "LUNCH", "DINNER", "SNACK"];

    // Determine which meal types have any empty slot
    const empty_types = new Set<MealType>();
    for (const day of days) {
      for (const mt of all_types) {
        if (!filled.has(`${day}|${mt}`)) empty_types.add(mt);
      }
    }

    // Score and rank candidates per meal type
    // Keep enough candidates so each day can show a different set of 3
    const pool_size = Math.min(3 * days.length, 50);

    const pool_by_type: Record<string, any[]> = {};
    for (const meal_type of empty_types) {
      const candidates = await this.repo.findCandidateMeals(
        meal_type,
        user_id,
        excluded_ids,
        max_prep,
      );

      const ranked = candidates
        .map((m) => {
          const cal = m.protein_grams * 4 + m.carb_grams * 4 + m.fat_grams * 9;
          // Normalised distance for each macro (avoid div-by-zero with || 1)
          const cal_score     = Math.abs(cal - slot_cal)                   / (slot_cal     || 1);
          const protein_score = Math.abs(m.protein_grams - slot_protein)   / (slot_protein || 1);
          const carbs_score   = Math.abs(m.carb_grams    - slot_carbs)     / (slot_carbs   || 1);
          const fat_score     = Math.abs(m.fat_grams     - slot_fat)       / (slot_fat     || 1);
          const score = 0.4 * cal_score + 0.3 * protein_score + 0.2 * carbs_score + 0.1 * fat_score;
          return { ...m, calories: Math.round(cal), _score: score };
        })
        .sort((a, b) => a._score - b._score)
        .slice(0, pool_size)
        .map(({ _score, ...m }) => m);

      pool_by_type[meal_type] = await Promise.all(
        ranked.map((m) => this.storage.addImageURL(m, MEAL_BUCKET)),
      );
    }

    // Build per-day suggestions, rotating through the pool so adjacent days differ
    const result: Record<string, Record<string, any>> = {};
    for (const [di, day] of days.entries()) {
      const day_slots: Record<string, any> = {};

      for (const mt of all_types) {
        if (filled.has(`${day}|${mt}`)) continue;
        const pool = pool_by_type[mt];
        if (!pool?.length) continue;

        day_slots[mt] = pool[(di * 3) % pool.length];
      }

      if (Object.keys(day_slots).length > 0) result[day] = day_slots;
    }

    return result;
  }

  async autofill_plan(user_id: string, plan_id: string) {
    const suggestions = await this.suggest_meals_for_plan(user_id, plan_id);

    await Promise.all(
      Object.entries(suggestions).flatMap(([date, slots]) =>
        Object.entries(slots).map(([meal_type, meal]) =>
          this.repo.addMeal(plan_id, {
            meal_id: meal.id,
            planned_date: date,
            meal_type: meal_type as MealType,
          }),
        ),
      ),
    );

    const updated = await this.repo.findById(plan_id);
    if (!updated) throw new NotFoundError("Meal plan not found");
    const { meals, ...planData } = updated;
    const transformed = await this.transformEntries(meals);
    return { ...planData, meals: transformed, days: groupMealsByDate(transformed) };
  }
}
