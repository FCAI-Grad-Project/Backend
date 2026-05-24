import { z } from "zod";

const DateParam = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format")
  .refine((val) => !isNaN(Date.parse(val)), "Must be a valid calendar date");

const MealType = z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]);
const Cuid = z.string().cuid("Must be a valid ID");

// ─────────────────────────────────────────────
// PLAN CRUD
// ─────────────────────────────────────────────

export const CreateMealPlanSchema = z
  .object({
    description: z.string().max(200).optional(),
    start_date: DateParam,
    end_date: DateParam,
  })
  .refine((d) => d.start_date <= d.end_date, {
    message: "'start_date' must be before or equal to 'end_date'",
    path: ["start_date"],
  });

export const UpdateMealPlanSchema = z
  .object({
    description: z.string().max(200).optional(),
    start_date: DateParam.optional(),
    end_date: DateParam.optional(),
  })
  .refine(
    (d) => {
      if (d.start_date && d.end_date) return d.start_date <= d.end_date;
      return true;
    },
    {
      message: "'start_date' must be before or equal to 'end_date'",
      path: ["start_date"],
    },
  );

export const MealPlanListQuery = z.object({
  page: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : 1))
    .pipe(z.number().int().positive()),
  limit: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : 10))
    .pipe(z.number().int().min(1).max(100)),
});

// ─────────────────────────────────────────────
// ROUTE PARAMS
// ─────────────────────────────────────────────

export const MealPlanIdParam = z.object({
  planId: Cuid,
});

export const MealPlanEntryParam = z.object({
  planId: Cuid,
  entryId: Cuid,
});

// ─────────────────────────────────────────────
// MEAL ENTRIES
// ─────────────────────────────────────────────

export const AddMealToPlanSchema = z.object({
  meal_id: Cuid,
  planned_date: DateParam,
  meal_type: MealType,
});

export const UpdatePlanMealSchema = z
  .object({
    planned_date: DateParam.optional(),
    meal_type: MealType.optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: "At least one field must be provided",
  });

// ─────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────

export type CreateMealPlanInput = z.infer<typeof CreateMealPlanSchema>;
export type UpdateMealPlanInput = z.infer<typeof UpdateMealPlanSchema>;
export type MealPlanListQueryType = z.infer<typeof MealPlanListQuery>;
export type MealPlanIdParamType = z.infer<typeof MealPlanIdParam>;
export type MealPlanEntryParamType = z.infer<typeof MealPlanEntryParam>;
export type AddMealToPlanInput = z.infer<typeof AddMealToPlanSchema>;
export type UpdatePlanMealInput = z.infer<typeof UpdatePlanMealSchema>;
