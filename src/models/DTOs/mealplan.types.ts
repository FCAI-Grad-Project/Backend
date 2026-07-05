import { z } from "zod";
import { makePaginationSchema } from "./shared.types";

// Date helper

const DateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format")
  .refine((v) => !isNaN(Date.parse(v)), "Must be a valid calendar date");

const MealTypeEnum = z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]);

export const MAX_PLAN_DAYS = 30;

// Route params

export const MealPlanIdParam = z.object({
  planId: z.string().cuid("Invalid plan ID"),
});
export type MealPlanIdParamType = z.infer<typeof MealPlanIdParam>;

export const MealPlanEntryParam = z.object({
  planId: z.string().cuid("Invalid plan ID"),
  entryId: z.string().cuid("Invalid entry ID"),
});
export type MealPlanEntryParamType = z.infer<typeof MealPlanEntryParam>;

// Query

export const MealPlanListQuery = makePaginationSchema();
export type MealPlanListQueryType = z.infer<typeof MealPlanListQuery>;

// Request bodies
const MealPlanBaseSchema = z.object({
  name: z.string().max(100).optional(),
  description: z.string().max(500).optional(),
  start_date: DateString,
  end_date: DateString,
});

export const CreateMealPlanSchema = MealPlanBaseSchema
  .refine(
    (d) => d.start_date <= d.end_date,
    { message: "end_date must be on or after start_date", path: ["end_date"] },
  )
  .refine(
    (d) => {
      const diff = (new Date(d.end_date).getTime() - new Date(d.start_date).getTime())
                   / (1000 * 60 * 60 * 24);
      return diff <= MAX_PLAN_DAYS;
    },
    { message: `Meal plan cannot exceed ${MAX_PLAN_DAYS} days`, path: ["end_date"] },
  );
export type CreateMealPlanInput = z.infer<typeof CreateMealPlanSchema>;

export const UpdateMealPlanSchema = MealPlanBaseSchema.partial()
  .refine(
    (d) => {
      if (d.start_date && d.end_date) return d.start_date <= d.end_date;
      return true;
    },
    { message: "end_date must be on or after start_date", path: ["end_date"] },
  )
  .refine(
    (d) => {
      if (!d.start_date || !d.end_date) return true;
      const diff = (new Date(d.end_date).getTime() - new Date(d.start_date).getTime())
                   / (1000 * 60 * 60 * 24);
      return diff <= MAX_PLAN_DAYS;
    },
    { message: `Meal plan cannot exceed ${MAX_PLAN_DAYS} days`, path: ["end_date"] },
  );
export type UpdateMealPlanInput = z.infer<typeof UpdateMealPlanSchema>;

export const AddMealToPlanSchema = z.object({
  meal_id: z.string().cuid("Invalid meal ID"),
  planned_date: DateString,
  meal_type: MealTypeEnum,
});
export type AddMealToPlanInput = z.infer<typeof AddMealToPlanSchema>;

export const UpdatePlanMealSchema = z
  .object({
    planned_date: DateString.optional(),
    meal_type: MealTypeEnum.optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "At least one field must be provided",
  });
export type UpdatePlanMealInput = z.infer<typeof UpdatePlanMealSchema>;

// Response shapes
export interface MealSummaryResp {
  id: string;
  name: string;
  type: string;
  image_key: string | null;
  protein_grams: number;
  carb_grams: number;
  fat_grams: number;
  serving_size: number;
  serving_unit: string;
}

export interface MealEntryResp {
  id: string;
  planned_date: Date;
  meal_type: string;
  meal: MealSummaryResp;
}

export interface MealPlanResp {
  id: string;
  name: string | null;
  description: string | null;
  start_date: Date;
  end_date: Date;
  created_at: Date;
}

export interface MealPlanListItem extends MealPlanResp {
  meal_count: number;
}

export interface MealPlanWithMealsResp extends MealPlanResp {
  meals: MealEntryResp[];
}

export interface MealPlanDayResp {
  date: string;
  meals: MealEntryResp[];
}

export interface MealPlanDetailResp extends MealPlanResp {
  days: MealPlanDayResp[];
}
