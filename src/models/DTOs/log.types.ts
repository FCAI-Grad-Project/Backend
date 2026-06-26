import { z } from "zod";
import { MASS_UNIT_TO_GRAMS, PORTION_UNITS } from "../../utils/nutrition";

/** YYYY-MM-DD date string, validated and coerced */
const DateParam = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format")
  .refine((val) => !isNaN(Date.parse(val)), "Must be a valid calendar date");

const MealType = z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]);

const PortionMultiplier = z
  .number({ error: "Portion multiplier must be a number" })
  .positive("Portion multiplier must be greater than 0")
  .max(10, "Portion multiplier cannot exceed 10")
  .default(1.0);

const Cuid = z.string().cuid("Must be a valid ID");

// ---------------------------------------------
// ROUTE PARAMS
// ---------------------------------------------

/** GET /daily-logs/:date  — and used across all /:date/* routes */
export const DailyLogDateParam = z.object({
  date: DateParam,
});

/** /:date/meals/:entryId */
export const DailyLogMealEntryParam = z.object({
  date: DateParam,
  entryId: Cuid,
});

/** /:date/ingredients/:entryId */
export const DailyLogIngredientEntryParam = z.object({
  date: DateParam,
  entryId: Cuid,
});

/** /:date/body/:entryId */
export const DailyLogBodyEntryParam = z.object({
  date: DateParam,
  entryId: Cuid,
});

// ---------------------------------------------
// QUERY STRINGS
// ---------------------------------------------

/** GET /daily-logs — history list with pagination */
export const DailyLogListQuery = z
  .object({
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
    from: DateParam.optional(),
    to: DateParam.optional(),
  })
  .refine(
    (data) => {
      if (data.from && data.to) return data.from <= data.to;
      return true;
    },
    {
      message: "'from' date must be before or equal to 'to' date",
      path: ["from"],
    },
  );

// ---------------------------------------------
// LOG BY MEAL
// ---------------------------------------------

/**
 * POST /daily-logs/:date/meals
 * Add a catalog meal entry to a day's log.
 */
export const AddMealEntryBody = z.object({
  meal_id: Cuid,
  meal_type: MealType,
  portion_multiplier: PortionMultiplier,
});

/**
 * PATCH /daily-logs/:date/meals/:entryId
 * Update only the portion or meal_type — meal_id is immutable after creation.
 */
export const UpdateMealEntryBody = z
  .object({
    meal_type: MealType.optional(),
    portion_multiplier: z
      .number()
      .positive("Portion multiplier must be greater than 0")
      .max(10, "Portion multiplier cannot exceed 10")
      .optional(),
    image_key: z.string().nullable().optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "At least one field must be provided",
  });

// ---------------------------------------------
// LOG BY INGREDIENT
// ---------------------------------------------

/**
 * Supported units for ingredient logging: universal mass units (converted by a
 * fixed factor) plus ingredient-dependent portion units (require a portion).
 */
const IngredientUnit = z.enum([
  ...(Object.keys(MASS_UNIT_TO_GRAMS) as [string, ...string[]]),
  ...PORTION_UNITS,
]);

/**
 * POST /daily-logs/:date/ingredients
 * Log a raw ingredient by quantity and unit.
 */
export const AddIngredientEntryBody = z.object({
  ingredient_id: Cuid,
  type: MealType,
  quantity: z
    .number({ error: "Quantity must be a number" })
    .positive("Quantity must be greater than 0")
    .max(10_000, "Quantity seems too large"),
  unit: IngredientUnit,
});

/**
 * PATCH /daily-logs/:date/ingredients/:entryId
 */
export const UpdateIngredientEntryBody = z
  .object({
    type: MealType.optional(),
    quantity: z
      .number()
      .positive("Quantity must be greater than 0")
      .max(10_000, "Quantity seems too large")
      .optional(),
    unit: IngredientUnit.optional(),
    image_key: z.string().nullable().optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "At least one field must be provided",
  });

// ---------------------------------------------
// LOG BY IMAGE (AI)
// ---------------------------------------------

/**
 * POST /daily-logs/analyze-image
 *
 * Expects multipart/form-data. The image file itself is handled by your
 * multipart middleware (e.g. multer/busboy). This schema validates the
 * non-file fields that accompany the upload.
 */
export const AnalyzeImageBody = z.object({
  /**
   * Optional hint to improve AI accuracy.
   * e.g. "grilled chicken with rice" or "this is a restaurant dish"
   */
  hint: z
    .string()
    .trim()
    .max(200, "Hint must be under 200 characters")
    .optional(),

  /**
   * The meal slot the user intends to log this as.
   * Used to pre-fill the confirmation form.
   */
  meal_type: MealType.optional(),
});

/**
 * Shape returned by the AI analysis step — used to type the
 * preview response and as input to the confirm step.
 * Not a request body; exported for reuse in your service layer.
 */
export const AIMealAnalysisResult = z.object({
  meal_name: z.string(),
  confidence: z.number().min(0).max(1),
  estimated_macros: z.object({
    calories: z.number().nonnegative(),
    protein_grams: z.number().nonnegative(),
    carb_grams: z.number().nonnegative(),
    fat_grams: z.number().nonnegative(),
    fiber_grams: z.number().nonnegative().optional(),
  }),
  serving_size: z.number().positive(),
  serving_unit: z.string(),
  ingredients: z
    .array(
      z.object({
        name: z.string(),
        quantity: z.number().positive(),
        unit: z.string(),
        calories: z.number().nonnegative(),
        protein_grams: z.number().nonnegative(),
        carb_grams: z.number().nonnegative(),
        fat_grams: z.number().nonnegative(),
      }),
    )
    .optional(),
  /** ID of a matching meal in the catalog, if the AI found one */
  matched_meal_id: z.string().cuid().optional(),
});

/**
 * POST /daily-logs/:date/meals/from-image
 *
 * Confirm & save an image-analyzed entry. The client sends back the
 * (possibly edited) AI analysis result plus the photo data for storage.
 */
export const ConfirmImageLogBody = z.object({
  meal_type: MealType,
  portion_multiplier: PortionMultiplier,

  /**
   * The raw base64-encoded image (without data URI prefix)
   * or the object key if you uploaded to S3 in the analyze step.
   */
  photo_key: z.string().min(1, "Photo reference is required"),

  /**
   * The AI analysis output — sent back from the client after
   * optional user edits. Validated again server-side.
   */
  ai_analysis: AIMealAnalysisResult,

  /**
   * If the AI matched a catalog meal, the user can confirm or reject it.
   * true  → create DailyLogMeal pointing to matched_meal_id
   * false → create DailyLogIngredient entries from ai_analysis.ingredients
   */
  use_matched_meal: z.boolean().default(false),
});

// ---------------------------------------------
// LOG Body Measurements
// ---------------------------------------------

export const BodyMeasurementsSchema = z.object({
  weight_kg: z.number().positive("Weight must be a positive number"),
  height_cm: z.number().positive("Height must be a positive number").optional(),
  waist_cm: z.number().positive("Waist must be a positive number").optional(),

  // Optionally accept a date; defaults to today server-side if omitted
  recorded_at: z.coerce
    .date()
    .optional()
    .describe("Date of measurement (defaults to today)"),
});

export const WaterSchema = z.object({
  water_ml: z.number().positive("water amount must be a positive number"),
});

export const UpdateCoverImageBody = z.object({
  meal_type: MealType,
  image_key: z.string().nullable(),
});

export const LogFromPlanBody = z.object({
  portion_multiplier: z.number().positive().max(10).optional(),
});

export const UpdateBodyMeasurementsScema = BodyMeasurementsSchema.partial();

export type WaterType = z.infer<typeof WaterSchema>;
export type DateParamType = z.infer<typeof DailyLogDateParam>;
export type DailyLogListQueryType = z.infer<typeof DailyLogListQuery>;
export type AddMealEntryBodyType = z.infer<typeof AddMealEntryBody>;
export type UpdateMealEntryBodyType = z.infer<typeof UpdateMealEntryBody>;
export type AddIngredientEntryBodyType = z.infer<typeof AddIngredientEntryBody>;
export type UpdateIngredientEntryBodyType = z.infer<
  typeof UpdateIngredientEntryBody
>;
export type AnalyzeImageBodyType = z.infer<typeof AnalyzeImageBody>;
export type AIMealAnalysisResultType = z.infer<typeof AIMealAnalysisResult>;
export type ConfirmImageLogBodyType = z.infer<typeof ConfirmImageLogBody>;

export type AddBodyMeasurementsType = z.infer<typeof BodyMeasurementsSchema>;
export type UpdateBodyMeasurementsType = z.infer<
  typeof UpdateBodyMeasurementsScema
>;
