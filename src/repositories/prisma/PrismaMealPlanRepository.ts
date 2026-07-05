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
      image_key: true,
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
  name: true,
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
        name: data.name,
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
        name: data.name,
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

  findOverlapping(user_id: string, start: Date, end: Date, exclude_plan_id?: string) {
    return this.db.mealPlan.findFirst({
      where: {
        user_id,
        ...(exclude_plan_id && { id: { not: exclude_plan_id } }),
        start_date: { lte: end },
        end_date:   { gte: start },
      },
      select: { id: true, description: true, start_date: true, end_date: true },
    });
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

  async findUserAllergyIngredientIds(user_id: string): Promise<string[]> {
    const userAllergies = await this.db.userAllergy.findMany({
      where: { user_id },
      select: { allergy: { select: { name: true } } },
    });

    if (!userAllergies.length) return [];

    const allergenNames = userAllergies.map((a) => a.allergy.name);

    // Map allergen names → Prisma OR conditions on Ingredient
    const conditions: object[] = [];
    for (const name of allergenNames) {
      switch (name) {
        case "Dairy":
          conditions.push({ type: { name: "Dairy" } });
          break;
        case "Gluten":
          conditions.push({ type: { name: "Grain" } });
          break;
        case "Eggs":
          conditions.push({ name: { contains: "egg", mode: "insensitive" } });
          break;
        case "Peanuts":
          conditions.push({ name: { contains: "peanut", mode: "insensitive" } });
          break;
        case "Nuts":
          for (const kw of ["almond","walnut","cashew","pecan","hazelnut","pistachio","macadamia","brazil nut","pine nut"]) {
            conditions.push({ name: { contains: kw, mode: "insensitive" } });
          }
          break;
        case "Fish":
          for (const kw of ["salmon","tuna","cod","tilapia","mackerel","sardine","anchovy","trout","herring","halibut"]) {
            conditions.push({ name: { contains: kw, mode: "insensitive" } });
          }
          break;
        case "Shellfish":
          for (const kw of ["shrimp","prawn","crab","lobster","mussel","clam","scallop","oyster"]) {
            conditions.push({ name: { contains: kw, mode: "insensitive" } });
          }
          break;
        case "Soy":
          for (const kw of ["soy","tofu","tempeh","edamame","miso"]) {
            conditions.push({ name: { contains: kw, mode: "insensitive" } });
          }
          break;
      }
    }

    if (!conditions.length) return [];

    const ingredients = await this.db.ingredient.findMany({
      where: { OR: conditions as any },
      select: { id: true },
    });

    return ingredients.map((i) => i.id);
  }

  async findUserGoalContext(user_id: string) {
    const [goals, profile] = await Promise.all([
      this.db.userGoals.findUnique({
        where: { user_id },
        select: { daily_calorie_target: true, dietary_type: true },
      }),
      this.db.userProfile.findUnique({
        where: { user_id },
        select: { cooking_skill: true },
      }),
    ]);

    return {
      daily_calorie_target: goals?.daily_calorie_target ?? null,
      dietary_type: goals?.dietary_type ?? null,
      cooking_skill: profile?.cooking_skill ?? null,
    };
  }

  findCandidateMeals(
    meal_type: MealType,
    user_id: string,
    excluded_ingredient_ids: string[],
    max_prep_minutes: number | null,
  ): Promise<CandidateMeal[]> {
    return this.db.meal.findMany({
      where: {
        type: meal_type,
        OR: [{ visibility: { is_public: true } }, { created_by: user_id }],
        ...(max_prep_minutes !== null && {
          estimated_time_to_prepare_min: { lte: max_prep_minutes },
        }),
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
        image_key: true,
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
