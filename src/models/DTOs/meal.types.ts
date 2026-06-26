import { MealPublicRequestStatus, MealType } from "../enums";
import z from "zod";
import { PaginationSchema } from "./shared.types";

const MealTypeEnum = z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]);

const MealIngredientInputSchema = z.object({
  ingredient_id: z.string().cuid("Invalid ingredient ID"),
  quantity: z.number().positive("Quantity must be positive"),
  unit: z.string().min(1).max(30),
});

export interface MealIngredientResp {
  ingredient_id: string;
  ingredient_name: string;
  quantity: number;
  unit: string;
  calories_contribution: number;
  protein_contribution: number;
  carb_contribution: number;
  fat_contribution: number;
}

export interface MealTagResp {
  id: string;
  name: string;
}

export interface MealResp {
  id: string;
  name: string;
  description: string | null;
  type: MealType;

  protein_grams: number;
  carb_grams: number;
  fat_grams: number;
  calories: number; // derived: protein*4 + carb*4 + fat*9

  serving_size: number;
  serving_unit: string;
  estimated_time_to_prepare_min: number;
  recipe_instructions: string | null;

  visibility: {
    is_public: boolean;
    is_approved: boolean;
  } | null;

  latest_public_request: {
    id: string;
    status: MealPublicRequestStatus;
    requested_at: Date;
    rejection_reason: string | null;
    rejected_at: Date | null;
    rejector: { id: string; email: string } | null;
  } | null;

  created_by: string | null;
  created_at: string; // ISO-8601
  updated_at: string;

  ingredients: MealIngredientResp[];
  tags: MealTagResp[];

  // Viewer-specific fields (omitted if not authenticated or not relevant)
  is_favorited?: boolean;
}

// schema
const MealBaseSchema = z.object({
  name: z.string().min(1, "Name is required").max(120),
  description: z.string().max(500).optional(),
  type: MealTypeEnum,
  protein_grams: z.number().nonnegative().optional(),
  carb_grams: z.number().nonnegative().optional(),
  fat_grams: z.number().nonnegative().optional(),
  serving_size: z.number().positive(),
  serving_unit: z.string().min(1).max(30),
  estimated_time_to_prepare_min: z.number().int().nonnegative(),
  recipe_instructions: z.string().optional(),
  is_public: z.boolean().optional().default(false),
  ingredients: z.array(MealIngredientInputSchema).optional(),
  tag_ids: z.array(z.string().cuid("Invalid tag ID")).optional(),
});

export const CreateMealSchema = MealBaseSchema.superRefine((data, ctx) => {
  const hasIngredients = !!data.ingredients?.length;
  if (data.protein_grams === undefined && !hasIngredients)
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["protein_grams"], message: "protein_grams is required when no ingredients are provided" });
  if (data.carb_grams === undefined && !hasIngredients)
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["carb_grams"], message: "carb_grams is required when no ingredients are provided" });
  if (data.fat_grams === undefined && !hasIngredients)
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["fat_grams"], message: "fat_grams is required when no ingredients are provided" });
});
export type CreateMealInput = z.infer<typeof CreateMealSchema>;

export const UpdateMealSchema = MealBaseSchema.partial();
export type UpdateMealInput = z.infer<typeof UpdateMealSchema>;

const TagBaseSchema = z.object({
  name: z.string().min(1, "Name is required").max(120),
  description: z.string().max(500).optional(),
});

export const CreateTagSchema = TagBaseSchema;
export type CreateTagInput = z.infer<typeof CreateTagSchema>;

export const UpdateTagSchema = TagBaseSchema.partial();
export type UpdateTagInput = z.infer<typeof UpdateTagSchema>;

export const MealSearchQuerySchema = z.object({
  page: z.string().optional().transform((v) => (v ? Number(v) : 1)).pipe(z.number().int().min(1)),
  limit: z.string().optional().transform((v) => (v ? Number(v) : 10)).pipe(z.number().int().min(1).max(100)),
  search: z.string().optional(),
  type: z.string().optional(),
  tag: z.string().optional(),
  ingredients: z
    .string()
    .optional()
    .transform((v) =>
      v ? v.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
    ),
  min_coverage: z
    .string()
    .optional()
    .transform((v) => (v !== undefined ? parseFloat(v) : 0))
    .pipe(z.number().min(0).max(1)),
});
export type MealSearchQueryType = z.infer<typeof MealSearchQuerySchema>;

export const TagSearchQuerySchema = PaginationSchema.extend({
  search: z.string().optional(),
});
export type TagSearchQueryType = z.infer<typeof TagSearchQuerySchema>;

export const MealNoteSchema = z.object({ note: z.string().min(1) });
export type MealNoteInput = z.infer<typeof MealNoteSchema>;
