import { BadRequestError } from "../errors/app.error";

// Nutrition is always stored per 100g. Users, however, measure ingredients in
// many units (grams, pieces, cups, ml, ...). These helpers convert a logged
// (quantity, unit) into grams so macro contributions can be computed uniformly.

/**
 * Universal mass units that convert to grams by a fixed factor, independent of
 * the ingredient. These never need a per-ingredient portion.
 */
export const MASS_UNIT_TO_GRAMS: Record<string, number> = {
  g: 1,
  kg: 1000,
  oz: 28.3495,
  lb: 453.592,
};

/**
 * Units whose gram weight depends on the ingredient and must be provided as an
 * IngredientPortion (count + volume units; volume is density-dependent so it is
 * stored as an ordinary portion too).
 */
export const PORTION_UNITS = [
  "ml",
  "l",
  "cup",
  "tbsp",
  "tsp",
  "pcs",
  "fl_oz",
] as const;

export type PortionUnit = (typeof PORTION_UNITS)[number];

export interface PortionLike {
  id?: string;
  unit: string;
  gram_weight: number;
}

export interface IngredientWeightInfo {
  /** Per-ingredient portions mapping a unit label -> grams of 1 unit. */
  portions?: PortionLike[] | null;
}

/**
 * Convert a logged (quantity, unit) into grams for an ingredient.
 *
 * Resolution order:
 *   1. universal mass unit (g/kg/oz/lb) -> quantity * fixed factor
 *   2. matching portion row             -> quantity * portion.gram_weight
 *   3. otherwise                        -> throw (never silently miscalculate)
 */
export function resolveGrams(
  quantity: number,
  unit: string,
  ingredient: IngredientWeightInfo,
): number {
  const normalizedUnit = unit.trim().toLowerCase();

  const massFactor = MASS_UNIT_TO_GRAMS[normalizedUnit];
  if (massFactor !== undefined) return quantity * massFactor;

  const portion = ingredient.portions?.find(
    (p) => p.unit.trim().toLowerCase() === normalizedUnit,
  );
  if (portion) return quantity * portion.gram_weight;

  if (normalizedUnit === "ml" || normalizedUnit === "l") {
    throw new BadRequestError(
      `No "${normalizedUnit}" portion is defined for this ingredient. Density varies per ingredient, so volume can't be converted automatically - log by mass (g/kg/oz/lb) instead, or ask an admin to add a "${normalizedUnit}" portion.`,
    );
  }

  throw new BadRequestError(
    `No "${normalizedUnit}" portion is defined for this ingredient`,
  );
}

export function resolveGramsById(
  quantity: number,
  portion_id: string,
  ingredient: IngredientWeightInfo,
): { grams: number; unit: string } {
  const p = ingredient.portions?.find((port) => port.id === portion_id);
  if (!p) throw new BadRequestError("Portion not found for this ingredient");
  return { grams: quantity * p.gram_weight, unit: p.unit };
}

export interface Macros100g {
  calories_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fat_per_100g: number;
}

export interface MacroAmounts {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

/**
 * Compute the absolute macro amounts for a given number of grams of an
 * ingredient whose macros are stored per 100g.
 */
export function macrosForGrams(macros: Macros100g, grams: number): MacroAmounts {
  const factor = grams / 100;
  return {
    calories: macros.calories_per_100g * factor,
    protein: macros.protein_per_100g * factor,
    carbs: macros.carbs_per_100g * factor,
    fat: macros.fat_per_100g * factor,
  };
}
