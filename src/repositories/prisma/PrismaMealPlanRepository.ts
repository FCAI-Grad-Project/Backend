import type { MealType, PrismaClient } from "@prisma/client";
import type {
  AddMealToPlanInput,
  CreateMealPlanInput,
  MealEntryResp,
  MealPlanResp,
  UpdateMealPlanInput,
  UpdatePlanMealInput,
} from "../../models/DTOs/mealplan.types";
import type {
  CandidateMeal,
  IMealPlanRepository,
  MealPlanMealWithPlan,
} from "../interfaces/IMealPlanRepository";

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

const PLAN_SELECT = {
  id: true,
  description: true,
  start_date: true,
  end_date: true,
  created_at: true,
} as const;

export class PrismaMealPlanRepository implements IMealPlanRepository {
  constructor(private db: PrismaClient) {}

  // --- Plan CRUD -------------------------------------------------------------

  create(user_id: string, data: CreateMealPlanInput): Promise<MealPlanResp> {
    return this.db.mealPlan.create({
      data: {
        user_id,
        description: data.description,
        start_date: new Date(data.start_date),
        end_date: new Date(data.end_date),
      },
      select: PLAN_SELECT,
    });
  }

  async findMany(user_id: string, page: number, limit: number) {
    const where = { user_id };
    const [plans, total] = await Promise.all([
      this.db.mealPlan.findMany({
        where,
        orderBy: { start_date: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: { ...PLAN_SELECT, _count: { select: { meals: true } } },
      }),
      this.db.mealPlan.count({ where }),
    ]);
    return {
      data: plans.map(({ _count, ...p }) => ({
        ...p,
        meal_count: _count.meals,
      })),
      total,
    };
  }

  findById(plan_id: string) {
    return this.db.mealPlan.findUnique({
      where: { id: plan_id },
      select: {
        ...PLAN_SELECT,
        user_id: true,
        meals: { select: MEAL_ENTRY_SELECT, orderBy: { planned_date: "asc" } },
      },
    });
  }

  findRaw(plan_id: string) {
    return this.db.mealPlan.findUnique({
      where: { id: plan_id },
      select: { id: true, user_id: true, start_date: true, end_date: true },
    });
  }

  update(
    plan_id: string,
    data: UpdateMealPlanInput,
    current_start: Date,
    current_end: Date,
  ): Promise<MealPlanResp> {
    return this.db.mealPlan.update({
      where: { id: plan_id },
      data: {
        description: data.description,
        start_date: data.start_date ? new Date(data.start_date) : current_start,
        end_date: data.end_date ? new Date(data.end_date) : current_end,
      },
      select: PLAN_SELECT,
    });
  }

  countEntriesOutOfRange(
    plan_id: string,
    start: Date,
    end: Date,
  ): Promise<number> {
    return this.db.mealPlanMeal.count({
      where: {
        meal_plan_id: plan_id,
        OR: [{ planned_date: { lt: start } }, { planned_date: { gt: end } }],
      },
    });
  }

  async delete(plan_id: string): Promise<void> {
    await this.db.mealPlan.delete({ where: { id: plan_id } });
  }

  // --- Meal entries ----------------------------------------------------------

  addMeal(plan_id: string, data: AddMealToPlanInput): Promise<MealEntryResp> {
    return this.db.mealPlanMeal.create({
      data: {
        meal_plan_id: plan_id,
        meal_id: data.meal_id,
        planned_date: new Date(data.planned_date),
        meal_type: data.meal_type as MealType,
      },
      select: MEAL_ENTRY_SELECT,
    });
  }

  updateMeal(
    entry_id: string,
    data: UpdatePlanMealInput,
  ): Promise<MealEntryResp> {
    return this.db.mealPlanMeal.update({
      where: { id: entry_id },
      data: {
        ...(data.planned_date && { planned_date: new Date(data.planned_date) }),
        ...(data.meal_type && { meal_type: data.meal_type as MealType }),
      },
      select: MEAL_ENTRY_SELECT,
    });
  }

  async removeMeal(entry_id: string): Promise<void> {
    await this.db.mealPlanMeal.delete({ where: { id: entry_id } });
  }

  findEntry(entry_id: string): Promise<MealPlanMealWithPlan | null> {
    return this.db.mealPlanMeal.findUnique({
      where: { id: entry_id },
      include: {
        meal_plan: {
          select: { user_id: true, start_date: true, end_date: true },
        },
      },
    });
  }

  async mealExists(meal_id: string): Promise<boolean> {
    const meal = await this.db.meal.findUnique({
      where: { id: meal_id },
      select: { id: true },
    });
    return meal !== null;
  }

  // --- Suggestion helpers ----------------------------------------------------

  async findDislikedIngredients(user_id: string): Promise<string[]> {
    const prefs = await this.db.userIngredientPreference.findMany({
      where: { user_id, is_disliked: true },
      select: { ingredient_id: true },
    });
    return prefs.map((p) => p.ingredient_id);
  }

  async findDailyCalorieTarget(user_id: string): Promise<number | null> {
    const goals = await this.db.userGoals.findUnique({
      where: { user_id },
      select: { daily_calorie_target: true },
    });
    return goals?.daily_calorie_target ?? null;
  }

  findCandidateMeals(
    meal_type: MealType,
    user_id: string,
    excluded_ingredient_ids: string[],
  ): Promise<CandidateMeal[]> {
    return this.db.meal.findMany({
      where: {
        type: meal_type,
        OR: [{ visibility: { is_public: true } }, { created_by: user_id }],
        ...(excluded_ingredient_ids.length > 0 && {
          NOT: {
            ingredients: {
              some: { ingredient_id: { in: excluded_ingredient_ids } },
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
  }
}
