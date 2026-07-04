import { z } from "zod";

/**
 * Shape actually published by the ML worker (Machine-Learning-Model/App/consumer.py)
 * onto the `food_detection.results` queue — verified directly against
 * FoodDetector.solution() in model.py. `name` is always one of the fixed
 * PORTION_CONFIG vocabulary keys, never open-ended free text.
 */
const MlDetectionItemBase = {
  name: z.string().min(1),
  confidence: z.number().min(0).max(100),
  unit: z.string().min(1),
  calories: z.number().nonnegative(),
  grams: z.number().nonnegative(),
  protein_g: z.number().nonnegative(),
  fat_g: z.number().nonnegative(),
  carbs_g: z.number().nonnegative(),
  area_pct: z.number().min(0).max(100),
  count: z.number().int().nonnegative(),
};

export const MlDetectionItemSchema = z.discriminatedUnion("mode", [
  z.object({
    ...MlDetectionItemBase,
    mode: z.literal("weight"),
    amount: z.number().nonnegative(),
    cal_per_100g: z.number().nonnegative(),
    estimation_method: z.enum(["area", "container", "reference", "container+reference"]),
  }),
  z.object({
    ...MlDetectionItemBase,
    mode: z.literal("count"),
    amount: z.number().nonnegative(),
    cal_per_unit: z.number().nonnegative(),
    estimation_method: z.literal("count"),
  }),
]);

export const MlDetectionResponseSchema = z.object({
  items: z.array(MlDetectionItemSchema),
  total_calories: z.number().nonnegative(),
  total_grams: z.number().nonnegative(),
  total_protein_g: z.number().nonnegative(),
  total_fat_g: z.number().nonnegative(),
  total_carbs_g: z.number().nonnegative(),
  estimation_quality: z.enum(["high", "medium", "low"]),
  requires_portion_confirmation: z.boolean(),
});

export type MlDetectionResponseType = z.infer<typeof MlDetectionResponseSchema>;
export type MlDetectionItemType = z.infer<typeof MlDetectionItemSchema>;
