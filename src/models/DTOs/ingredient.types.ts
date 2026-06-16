import z from "zod";

export interface IngredientTypeResp {
  id: string;
  name: string;
}

export interface IngredientAlternativeResp {
  id: string;
  name: string;
  calories_per_100g: number;
}

export interface IngredientResp {
  id: string;
  name: string;
  emoji: string | null;

  protein_per_100g: number;
  fat_per_100g: number;
  carbs_per_100g: number;
  calories_per_100g: number;

  base_unit_weight: number;

  type: IngredientTypeResp;
  alternatives: IngredientAlternativeResp[];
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

  base_unit_weight: z.number().positive().optional().default(1.0),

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
