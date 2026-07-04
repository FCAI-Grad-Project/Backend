import type { FoodDetection, FoodDetectionItem, FoodDetectionKeyMapping, FoodDetectionStatus } from "@prisma/client";
import type { JsonValue } from "@prisma/client/runtime/client";

export type ResolvedIngredientSummary = {
  id: string;
  name: string;
  emoji: string | null;
  image_key: string | null;
  calories_per_100g: number;
  protein_per_100g: number;
  fat_per_100g: number;
  carbs_per_100g: number;
};

export type ResolvedMealSummary = {
  id: string;
  name: string;
  image_key: string | null;
  serving_size: number;
  serving_unit: string;
};

export type DetectionWithItems = FoodDetection & {
  items: (FoodDetectionItem & {
    ingredient: ResolvedIngredientSummary | null;
    meal: ResolvedMealSummary | null;
  })[];
};

export type FoodDetectionItemInput = {
  raw_name: string;
  confidence: number;
  mode: "weight" | "count";
  amount: number;
  unit: string;
  calories: number;
  grams: number;
  protein_g: number;
  fat_g: number;
  carbs_g: number;
  area_pct: number;
  count: number;
  estimation_method: string;
  ingredient_id?: string | null;
  meal_id?: string | null;
};

export interface food_detection {
  create(user_id: string, image_key: string): Promise<FoodDetection>;
  get_by_id(id: string, user_id: string): Promise<DetectionWithItems>;
  find_by_user(user_id: string, skip: number, take: number): Promise<[DetectionWithItems[], number]>;
  update_result(data: {
    id: string;
    status: FoodDetectionStatus;
    ml_response?: JsonValue;
    error_msg?: string;
  }): Promise<FoodDetection | null>;
  find_key_mappings(ml_keys: string[]): Promise<FoodDetectionKeyMapping[]>;
  save_resolved_result(data: {
    id: string;
    ml_response: JsonValue;
    items: FoodDetectionItemInput[];
  }): Promise<DetectionWithItems | null>;
}
