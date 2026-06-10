import { DietaryType } from "../../models/enums";

/**
 * Macro ratios (% of total calories) by dietary type.
 * Exported so adaptation.service.ts and goal.controller.ts share the same table.
 */
export const MACRO_RATIOS_PUBLIC: Record<
  DietaryType,
  { protein: number; fat: number; carbs: number }
> = {
  [DietaryType.MEDITERRANEAN]: { protein: 25, fat: 35, carbs: 40 },
  [DietaryType.BALANCED]:      { protein: 30, fat: 30, carbs: 40 },
  [DietaryType.VEGAN]:         { protein: 22, fat: 25, carbs: 53 },
  [DietaryType.PESCATARIAN]:   { protein: 28, fat: 30, carbs: 42 },
  [DietaryType.KETO]:          { protein: 25, fat: 70, carbs: 5  },
};
