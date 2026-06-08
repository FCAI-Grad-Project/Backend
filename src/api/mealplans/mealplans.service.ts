import { MealType } from "@prisma/client";
import { StatusCodes } from "http-status-codes";
import { AppError, NotFoundError } from "../../errors/app.error";
import { db } from "../../lib/db";
import type {
  AddMealToPlanInput,
  CreateMealPlanInput,
  UpdateMealPlanInput,
  UpdatePlanMealInput,
} from "../../models/DTOs/mealplan.types";

const MEAL_ENTRY_SELECT = {
  id: true,
  planned_date: true,
  meal_type: true,
  meal: {
    select: {
      id: true,
      name: true,
      type: true,
      protein_grams: true,
      carb_grams: true,
      fat_grams: true,
      serving_size: true,
      serving_unit: true,
    },
  },
} as const;

export class MealPlanService {
  // ─── Plan CRUD ───────────────────────────────────────────────────────────

  async create_plan(user_id: string, data: CreateMealPlanInput) {
    return db.mealPlan.create({
      data: {
        user_id,
        description: data.description,
        start_date: new Date(data.start_date),
        end_date: new Date(data.end_date),
      },
      select: {
        id: true,
        description: true,
        start_date: true,
        end_date: true,
        created_at: true,
      },
    });
  }

  async get_plans(user_id: string, page: number, limit: number) {
    const where = { user_id };
    const [plans, total] = await Promise.all([
      db.mealPlan.findMany({
        where,
        orderBy: { start_date: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          description: true,
          start_date: true,
          end_date: true,
          created_at: true,
          _count: { select: { meals: true } },
        },
      }),
      db.mealPlan.count({ where }),
    ]);

    return {
      data: plans.map(({ _count, ...p }) => ({
        ...p,
        meal_count: _count.meals,
      })),
      meta: {
        total,
        page,
        limit,
        total_pages: Math.ceil(total / limit),
      },
    };
  }

  async get_plan_by_id(user_id: string, plan_id: string) {
    const plan = await db.mealPlan.findUnique({
      where: { id: plan_id },
      select: {
        id: true,
        user_id: true,
        description: true,
        start_date: true,
        end_date: true,
        created_at: true,
        meals: { select: MEAL_ENTRY_SELECT, orderBy: { planned_date: "asc" } },
      },
    });
    if (!plan || plan.user_id !== user_id) throw new NotFoundError("Meal plan not found");
    const { user_id: _, ...rest } = plan;
    return rest;
  }

  async update_plan(user_id: string, plan_id: string, data: UpdateMealPlanInput) {
    const plan = await db.mealPlan.findUnique({ where: { id: plan_id } });
    if (!plan || plan.user_id !== user_id) throw new NotFoundError("Meal plan not found");

    const new_start = data.start_date ? new Date(data.start_date) : plan.start_date;
    const new_end = data.end_date ? new Date(data.end_date) : plan.end_date;

    // If the date range narrows, ensure no existing entries fall outside it
    const out_of_range = await db.mealPlanMeal.count({
      where: {
        meal_plan_id: plan_id,
        OR: [
          { planned_date: { lt: new_start } },
          { planned_date: { gt: new_end } },
        ],
      },
    });
    if (out_of_range > 0) {
      throw new AppError(
        "Cannot shrink date range: some planned meals fall outside the new range",
        StatusCodes.BAD_REQUEST,
      );
    }

    return db.mealPlan.update({
      where: { id: plan_id },
      data: {
        description: data.description,
        start_date: new_start,
        end_date: new_end,
      },
      select: {
        id: true,
        description: true,
        start_date: true,
        end_date: true,
        created_at: true,
      },
    });
  }

  async delete_plan(user_id: string, plan_id: string) {
    const plan = await db.mealPlan.findUnique({ where: { id: plan_id } });
    if (!plan || plan.user_id !== user_id) throw new NotFoundError("Meal plan not found");
    await db.mealPlan.delete({ where: { id: plan_id } });
  }

  // ─── Meal Entries ─────────────────────────────────────────────────────────

  async add_meal_to_plan(user_id: string, plan_id: string, data: AddMealToPlanInput) {
    const plan = await db.mealPlan.findUnique({ where: { id: plan_id } });
    if (!plan || plan.user_id !== user_id) throw new NotFoundError("Meal plan not found");

    const planned = new Date(data.planned_date);
    const start = new Date(plan.start_date.toISOString().slice(0, 10));
    const end = new Date(plan.end_date.toISOString().slice(0, 10));
    if (planned < start || planned > end) {
      throw new AppError(
        "planned_date must be within the plan's date range",
        StatusCodes.BAD_REQUEST,
      );
    }

    const meal = await db.meal.findUnique({ where: { id: data.meal_id }, select: { id: true } });
    if (!meal) throw new NotFoundError("Meal not found");

    return db.mealPlanMeal.create({
      data: {
        meal_plan_id: plan_id,
        meal_id: data.meal_id,
        planned_date: planned,
        meal_type: data.meal_type as MealType,
      },
      select: MEAL_ENTRY_SELECT,
    });
  }

  async update_plan_meal(
    user_id: string,
    plan_id: string,
    entry_id: string,
    data: UpdatePlanMealInput,
  ) {
    const entry = await db.mealPlanMeal.findUnique({
      where: { id: entry_id },
      include: { meal_plan: { select: { user_id: true, start_date: true, end_date: true } } },
    });
    if (!entry || entry.meal_plan_id !== plan_id || entry.meal_plan.user_id !== user_id) {
      throw new NotFoundError("Meal plan entry not found");
    }

    if (data.planned_date) {
      const planned = new Date(data.planned_date);
      const start = new Date(entry.meal_plan.start_date.toISOString().slice(0, 10));
      const end = new Date(entry.meal_plan.end_date.toISOString().slice(0, 10));
      if (planned < start || planned > end) {
        throw new AppError(
          "planned_date must be within the plan's date range",
          StatusCodes.BAD_REQUEST,
        );
      }
    }

    return db.mealPlanMeal.update({
      where: { id: entry_id },
      data: {
        ...(data.planned_date && { planned_date: new Date(data.planned_date) }),
        ...(data.meal_type && { meal_type: data.meal_type as MealType }),
      },
      select: MEAL_ENTRY_SELECT,
    });
  }

  async remove_meal_from_plan(user_id: string, plan_id: string, entry_id: string) {
    const entry = await db.mealPlanMeal.findUnique({
      where: { id: entry_id },
      include: { meal_plan: { select: { user_id: true } } },
    });
    if (!entry || entry.meal_plan_id !== plan_id || entry.meal_plan.user_id !== user_id) {
      throw new NotFoundError("Meal plan entry not found");
    }
    await db.mealPlanMeal.delete({ where: { id: entry_id } });
  }

  // ─── Rule-based suggestions ───────────────────────────────────────────────

  async suggest_meals_for_plan(user_id: string, plan_id: string) {
    const plan = await db.mealPlan.findUnique({
      where: { id: plan_id },
      include: { meals: { select: { planned_date: true, meal_type: true } } },
    });
    if (!plan || plan.user_id !== user_id) throw new NotFoundError("Meal plan not found");

    const [dislikedPrefs, goals] = await Promise.all([
      db.userIngredientPreference.findMany({
        where: { user_id, is_disliked: true },
        select: { ingredient_id: true },
      }),
      db.userGoals.findUnique({
        where: { user_id },
        select: { daily_calorie_target: true },
      }),
    ]);

    const disliked_ids = dislikedPrefs.map((p) => p.ingredient_id);
    const daily_calories = goals?.daily_calorie_target ?? 2000;

    // Build set of already-filled slots: "date|meal_type"
    const filled = new Set(
      plan.meals.map(
        (m) => `${m.planned_date.toISOString().slice(0, 10)}|${m.meal_type}`,
      ),
    );

    // Enumerate all days in range
    const days: string[] = [];
    const cursor = new Date(plan.start_date);
    const end = new Date(plan.end_date);
    while (cursor <= end) {
      days.push(cursor.toISOString().slice(0, 10));
      cursor.setDate(cursor.getDate() + 1);
    }

    const all_types: MealType[] = ["BREAKFAST", "LUNCH", "DINNER", "SNACK"];
    const calories_per_slot = daily_calories / all_types.length;

    // Find empty slots grouped by meal_type
    const empty_types = new Set<MealType>();
    for (const day of days) {
      for (const mt of all_types) {
        if (!filled.has(`${day}|${mt}`)) empty_types.add(mt);
      }
    }

    // For each meal type, fetch candidates and score them
    const suggestions_by_type: Record<string, any[]> = {};
    for (const meal_type of empty_types) {
      const candidates = await db.meal.findMany({
        where: {
          type: meal_type,
          OR: [{ is_public: true }, { created_by: user_id }],
          ...(disliked_ids.length > 0 && {
            NOT: {
              ingredients: {
                some: { ingredient_id: { in: disliked_ids } },
              },
            },
          }),
        },
        select: {
          id: true,
          name: true,
          type: true,
          protein_grams: true,
          carb_grams: true,
          fat_grams: true,
          serving_size: true,
          serving_unit: true,
          estimated_time_to_prepare_min: true,
        },
        take: 50,
      });

      // Score by calorie proximity to target per slot
      const scored = candidates
        .map((m) => {
          const cal = m.protein_grams * 4 + m.carb_grams * 4 + m.fat_grams * 9;
          return { ...m, calories: Math.round(cal), _score: Math.abs(cal - calories_per_slot) };
        })
        .sort((a, b) => a._score - b._score)
        .slice(0, 3)
        .map(({ _score, ...m }) => m);

      suggestions_by_type[meal_type] = scored;
    }

    // Build response: { [date]: { BREAKFAST: [...], LUNCH: [...], ... } }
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
