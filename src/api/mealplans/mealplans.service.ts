import { MealType } from "@prisma/client";
import { StatusCodes } from "http-status-codes";
import { AppError, NotFoundError } from "../../errors/app.error";
import type { IMealPlanRepository } from "../../repositories/interfaces/IMealPlanRepository";
import type {
  AddMealToPlanInput,
  CreateMealPlanInput,
  UpdateMealPlanInput,
  UpdatePlanMealInput,
} from "../../models/DTOs/mealplan.types";

export class MealPlanService {
  constructor(private repo: IMealPlanRepository) {}

  // --- Plan CRUD -----------------------------------------------------------

  async create_plan(user_id: string, data: CreateMealPlanInput) {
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
    const { user_id: _, ...rest } = plan;
    return rest;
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

    return this.repo.addMeal(plan_id, data);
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

    return this.repo.updateMeal(entry_id, data);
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

    const [disliked_ids, daily_calorie_target] = await Promise.all([
      this.repo.findDislikedIngredients(user_id),
      this.repo.findDailyCalorieTarget(user_id),
    ]);

    const daily_calories = daily_calorie_target ?? 2000;

    const filled = new Set(
      plan.meals.map(
        (m) => `${m.planned_date.toISOString().slice(0, 10)}|${m.meal_type}`,
      ),
    );

    const days: string[] = [];
    const cursor = new Date(plan.start_date);
    const end = new Date(plan.end_date);
    while (cursor <= end) {
      days.push(cursor.toISOString().slice(0, 10));
      cursor.setDate(cursor.getDate() + 1);
    }

    const all_types: MealType[] = ["BREAKFAST", "LUNCH", "DINNER", "SNACK"];
    const calories_per_slot = daily_calories / all_types.length;

    const empty_types = new Set<MealType>();
    for (const day of days) {
      for (const mt of all_types) {
        if (!filled.has(`${day}|${mt}`)) empty_types.add(mt);
      }
    }

    const suggestions_by_type: Record<string, any[]> = {};
    for (const meal_type of empty_types) {
      const candidates = await this.repo.findCandidateMeals(
        meal_type,
        user_id,
        disliked_ids,
      );
      suggestions_by_type[meal_type] = candidates
        .map((m) => {
          const cal = m.protein_grams * 4 + m.carb_grams * 4 + m.fat_grams * 9;
          return {
            ...m,
            calories: Math.round(cal),
            _score: Math.abs(cal - calories_per_slot),
          };
        })
        .sort((a, b) => a._score - b._score)
        .slice(0, 3)
        .map(({ _score, ...m }) => m);
    }

    const result: Record<string, Record<string, any[]>> = {};
    for (const day of days) {
      const day_slots: Record<string, any[]> = {};
      for (const mt of all_types) {
        if (!filled.has(`${day}|${mt}`) && suggestions_by_type[mt]) {
          day_slots[mt] = suggestions_by_type[mt];
        }
      }
      if (Object.keys(day_slots).length > 0) result[day] = day_slots;
    }

    return result;
  }
}
