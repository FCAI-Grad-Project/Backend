import type { MealType } from "@prisma/client";
import type {
  AddMealToPlanInput,
  CreateMealPlanInput,
  MealEntryResp,
  MealPlanListItem,
  MealPlanResp,
  MealPlanWithMealsResp,
  UpdateMealPlanInput,
  UpdatePlanMealInput,
} from "../../models/DTOs/mealplan.types";

export interface MealPlanMealWithPlan {
  id: string;
  meal_plan_id: string;
  meal_id: string;
  planned_date: Date;
  meal_type: MealType;
  meal_plan: {
    user_id: string;
    start_date: Date;
    end_date: Date;
  };
}

export interface CandidateMeal {
  id: string;
  name: string;
  type: MealType;
  image_key: string | null;
  protein_grams: number;
  carb_grams: number;
  fat_grams: number;
  serving_size: number;
  serving_unit: string;
  estimated_time_to_prepare_min: number;
}

export interface IMealPlanRepository {
  // Plan CRUD
  create(user_id: string, data: CreateMealPlanInput): Promise<MealPlanResp>;

  findMany(
    user_id: string,
    page: number,
    limit: number,
  ): Promise<{ data: MealPlanListItem[]; total: number }>;

  findById(
    plan_id: string,
  ): Promise<(MealPlanWithMealsResp & { user_id: string }) | null>;

  findRaw(plan_id: string): Promise<{
    id: string;
    user_id: string;
    start_date: Date;
    end_date: Date;
  } | null>;

  update(
    plan_id: string,
    data: UpdateMealPlanInput,
    current_start: Date,
    current_end: Date,
  ): Promise<MealPlanResp>;

  countEntriesOutOfRange(
    plan_id: string,
    start: Date,
    end: Date,
  ): Promise<number>;

  delete(plan_id: string): Promise<void>;

  findOverlapping(
    user_id: string,
    start: Date,
    end: Date,
    exclude_plan_id?: string,
  ): Promise<{ id: string; description: string | null; start_date: Date; end_date: Date } | null>;

  // Meal entries
  addMeal(plan_id: string, data: AddMealToPlanInput): Promise<MealEntryResp>;

  updateMeal(
    entry_id: string,
    data: UpdatePlanMealInput,
  ): Promise<MealEntryResp>;

  removeMeal(entry_id: string): Promise<void>;

  findEntry(entry_id: string): Promise<MealPlanMealWithPlan | null>;

  mealExists(meal_id: string): Promise<boolean>;

  // Suggestion helpers
  findDislikedIngredients(user_id: string): Promise<string[]>;

  findUserAllergyIngredientIds(user_id: string): Promise<string[]>;

  findUserGoalContext(user_id: string): Promise<{
    daily_calorie_target: number | null;
    dietary_type: string | null;
    cooking_skill: string | null;
  } | null>;

  findCandidateMeals(
    meal_type: MealType,
    user_id: string,
    excluded_ingredient_ids: string[],
    max_prep_minutes: number | null,
  ): Promise<CandidateMeal[]>;
}
