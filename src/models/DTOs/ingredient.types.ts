import z from "zod";
import { PORTION_UNITS } from "../../utils/nutrition";
import { PaginationSchema } from "./shared.types";

export const IngredientSearchQuerySchema = PaginationSchema.extend({
  search: z.string().optional(),
  type: z.string().optional(),
});
export type IngredientSearchQueryType = z.infer<
  typeof IngredientSearchQuerySchema
>;

export interface IngredientTypeResp {
  id: string;
  name: string;
}

export interface IngredientAlternativeResp {
  id: string;
  name: string;
  calories_per_100g: number;
}

export interface IngredientPortionResp {
  id: string;
  unit: string;
  label: string | null;
  gram_weight: number;
}

export interface IngredientResp {
  id: string;
  name: string;
  emoji: string | null;

  protein_per_100g: number;
  fat_per_100g: number;
  carbs_per_100g: number;
  calories_per_100g: number;

  type: IngredientTypeResp;
  alternatives: IngredientAlternativeResp[];
  portions: IngredientPortionResp[];
}

// schema
const IngredientBaseSchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  emoji: z.string().emoji("Must be a valid emoji").max(8).optional().nullable(),

  barcode: z.string().max(50).optional().nullable(),
  brand: z.string().max(100).optional().nullable(),

  protein_per_100g: z.number().nonnegative(),
  fat_per_100g: z.number().nonnegative(),
  carbs_per_100g: z.number().nonnegative(),
  calories_per_100g: z.number().nonnegative(),

  ingredient_type_id: z.string().cuid("Invalid ingredient type ID"),

  // Optional list of alternative ingredient IDs
  alternative_ids: z
    .array(z.string().cuid("Invalid alternative ingredient ID"))
    .optional(),
});

// create
export const CreateIngredientSchema = IngredientBaseSchema;
export type CreateIngredientInput = z.infer<typeof CreateIngredientSchema>;

// update
export const UpdateIngredientSchema = IngredientBaseSchema.partial();
export type UpdateIngredientInput = z.infer<typeof UpdateIngredientSchema>;

export const AddAlternativesSchema = z.object({
  alternative_ids: z
    .array(z.string().cuid("Invalid ingredient ID"))
    .min(1, "At least one alternative required")
    .max(20, "Too many alternatives in one request"),
});

export type CreateAltIngredientInput = z.infer<typeof AddAlternativesSchema>;

// --- Portions (measurable units) ---

// Portions only cover ingredient-dependent units. Mass units (g/kg/oz/lb)
// convert by a fixed factor in code and must never be stored as a portion.
const PortionUnitSchema = z.enum(PORTION_UNITS, {
  message: `Unit must be one of: ${PORTION_UNITS.join(", ")}`,
});

export const CreatePortionSchema = z.object({
  unit: PortionUnitSchema,
  label: z.string().trim().min(1).max(60).optional(),
  gram_weight: z.number().positive("gram_weight must be greater than 0"),
});
export type CreatePortionInput = z.infer<typeof CreatePortionSchema>;

export const UpdatePortionSchema = z
  .object({
    unit: PortionUnitSchema.optional(),
    label: z.string().trim().min(1).max(60).optional().nullable(),
    gram_weight: z.number().positive("gram_weight must be greater than 0").optional(),
  })
  .refine((d) => d.unit !== undefined || d.gram_weight !== undefined || d.label !== undefined, {
    message: "At least one of unit, label, or gram_weight is required",
  });
export type UpdatePortionInput = z.infer<typeof UpdatePortionSchema>;
