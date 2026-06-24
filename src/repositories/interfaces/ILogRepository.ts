import type { Prisma } from "@prisma/client";
import type {
  AddBodyMeasurementsType,
  AddIngredientEntryBodyType,
  AddMealEntryBodyType,
  UpdateBodyMeasurementsType,
  UpdateIngredientEntryBodyType,
  UpdateMealEntryBodyType,
} from "../../models/DTOs/log.types";

export type DailyLogWithEntries = Prisma.DailyLogGetPayload<{
  include: {
    meals: {
      select: {
        id: true;
        meal_id: true;
        meal_type: true;
        portion_multiplier: true;
        created_at: true;
      };
    };
    ingredients: {
      select: {
        id: true;
        ingredient_id: true;
        type: true;
        quantity: true;
        unit: true;
        created_at: true;
      };
    };
    images: {
      select: {
        id: true;
        image_key: true;
        ai_meal_info: true;
        nutrition_info: true;
        matched_meal_id: true;
        created_at: true;
      };
    };
    body_measurement: {
      select: {
        id: true;
        recorded_at: true;
        weight_kg: true;
        height_cm: true;
        waist_cm: true;
        bmi: true;
        rfm: true;
        lbm_kg: true;
        bmr: true;
        tdee: true;
        ibw_kg: true;
      };
    };
  };
}>;

export type MealLogEntry = {
  id: string;
  meal_id: string | null;
  meal_type: string;
  portion_multiplier: number;
  created_at: Date;
};

export type IngredientLogEntry = {
  id: string;
  ingredient_id: string | null;
  type: string;
  quantity: number;
  unit: string;
  created_at: Date;
};

export type BodyMeasurementEntry = Prisma.BodyMeasurementGetPayload<{}>;

export type UserProfileForMeasurement = Prisma.UserProfileGetPayload<{}>;

export type DateRangeFilter = {
  start?: Date;
  end?: Date;
};

export interface ILogRepository {
  // Daily logs
  findLogs(user_id: string, filter: DateRangeFilter, skip: number, take: number): Promise<DailyLogWithEntries[]>;
  countLogs(user_id: string, filter: DateRangeFilter): Promise<number>;
  findLog(user_id: string, date: Date): Promise<DailyLogWithEntries | null>;

  // Meal log entries
  findMealById(id: string): Promise<{
    id: string;
    protein_grams: number;
    carb_grams: number;
    fat_grams: number;
  } | null>;
  addMealToLog(user_id: string, date: Date, entry: {
    meal_id: string;
    meal_type: string;
    portion_multiplier: number;
  }, delta: {
    total_calories: number;
    total_protein: number;
    total_carbs: number;
    total_fat: number;
  }): Promise<MealLogEntry>;
  findMealLogEntry(id: string): Promise<{
    id: string;
    portion_multiplier: number;
    meal_type: string;
    daily_log: { user_id: string };
    meal: { protein_grams: number; carb_grams: number; fat_grams: number } | null;
  } | null>;
  updateMealLogEntry(user_id: string, date: Date, id: string, data: UpdateMealEntryBodyType, delta: {
    total_calories: number;
    total_protein: number;
    total_carbs: number;
    total_fat: number;
  }): Promise<MealLogEntry>;
  deleteMealLogEntry(user_id: string, date: Date, id: string, delta: {
    total_calories: number;
    total_protein: number;
    total_carbs: number;
    total_fat: number;
  }): Promise<void>;

  // Ingredient log entries
  findIngredientById(id: string): Promise<{
    id: string;
    calories_per_100g: number;
    protein_per_100g: number;
    carbs_per_100g: number;
    fat_per_100g: number;
    portions: { unit: string; gram_weight: number }[];
  } | null>;
  addIngredientToLog(user_id: string, date: Date, entry: {
    ingredient_id: string;
    type: string;
    quantity: number;
    unit: string;
  }, delta: {
    total_calories: number;
    total_protein: number;
    total_carbs: number;
    total_fat: number;
  }): Promise<IngredientLogEntry>;
  findIngredientLogEntry(id: string): Promise<{
    id: string;
    quantity: number;
    unit: string;
    type: string;
    daily_log: { user_id: string };
    ingredient: {
      calories_per_100g: number;
      protein_per_100g: number;
      carbs_per_100g: number;
      fat_per_100g: number;
      portions: { unit: string; gram_weight: number }[];
    } | null;
  } | null>;
  updateIngredientLogEntry(user_id: string, date: Date, id: string, updates: {
    quantity?: number;
    unit?: string;
    type?: string;
    image_key?: string | null;
  }, delta: { total_calories: number; total_protein: number; total_carbs: number; total_fat: number }): Promise<IngredientLogEntry>;
  deleteIngredientLogEntry(user_id: string, date: Date, id: string, delta: {
    total_calories: number;
    total_protein: number;
    total_carbs: number;
    total_fat: number;
  }): Promise<void>;

  // Water
  upsertWater(user_id: string, date: Date, increment: number): Promise<{ water_ml: number | null }>;
  getWater(user_id: string, date: Date): Promise<{ water_ml: number | null } | null>;
  updateWater(user_id: string, date: Date, new_value: number): Promise<{ water_ml: number | null }>;

  // Body measurements
  findMeasurements(user_id: string, filter: DateRangeFilter, skip: number, take: number): Promise<Array<{ weight_kg: number; height_cm: number | null; waist_cm: number | null }>>;
  countMeasurements(user_id: string, filter: DateRangeFilter): Promise<number>;
  getUserProfile(user_id: string): Promise<UserProfileForMeasurement | null>;
  findLatestMeasurement(user_id: string): Promise<{ id: string; recorded_at: Date } | null>;
  findLatestMeasurementExcluding(user_id: string, exclude_id: string): Promise<BodyMeasurementEntry | null>;
  findMeasurementById(id: string): Promise<BodyMeasurementEntry | null>;
  upsertMeasurement(user_id: string, recorded_at: Date, date: Date, data: {
    weight_kg: number;
    height_cm?: number;
    waist_cm?: number;
    derived: Record<string, number | null>;
    is_most_recent: boolean;
  }): Promise<BodyMeasurementEntry>;
  updateMeasurement(id: string, data: {
    weight_kg: number;
    height_cm: number | null;
    waist_cm?: number;
    derived: Record<string, number | null>;
    is_most_recent: boolean;
    user_id: string;
  }): Promise<BodyMeasurementEntry>;
  deleteMeasurement(user_id: string, id: string, roll_back_to?: BodyMeasurementEntry | null): Promise<void>;

  // Cover images
  setCoverImage(user_id: string, date: Date, meal_type: string, image_key: string | null): Promise<void>;
}
