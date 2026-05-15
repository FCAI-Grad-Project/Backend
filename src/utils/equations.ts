import {
  ActivityLevel,
  Gender,
  GoalType,
  DietaryType,
  ProgressPace,
} from "@prisma/client";

// Mirrors the BodyType enum in schema.prisma — replace with Prisma import after migration
export enum BodyType {
  LEAN = "LEAN",
  AVERAGE = "AVERAGE",
  OVERWEIGHT = "OVERWEIGHT",
}

// ─────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────

export interface MacroGrams {
  protein_grams: number;
  carb_grams: number;
  fat_grams: number;
}

export interface UserProfileInput {
  weight_kg: number;
  height_cm: number;
  age_years: number;
  gender: Gender;
  activity_level: ActivityLevel;
}

// ─────────────────────────────────────────────
// 1. BASAL METABOLIC RATE (BMR)
// ─────────────────────────────────────────────

/**
 * Mifflin-St Jeor equation — standard BMR for general users.
 * Men:   BMR = (10 × W) + (6.25 × H) − (5 × A) + 5
 * Women: BMR = (10 × W) + (6.25 × H) − (5 × A) − 161
 */
export function calcBMR_MifflinStJeor(
  weight_kg: number,
  height_cm: number,
  age_years: number,
  gender: Gender,
): number {
  const base = 10 * weight_kg + 6.25 * height_cm - 5 * age_years;
  return gender === Gender.MALE ? base + 5 : base - 161;
}

/**
 * Cunningham equation — preferred for athletic / high-LBM users.
 * BMR = 500 + (22 × LBM_kg)
 */
export function calcBMR_Cunningham(lbm_kg: number): number {
  return 500 + 22 * lbm_kg;
}

// ─────────────────────────────────────────────
// 2. TOTAL DAILY ENERGY EXPENDITURE (TDEE)
// ─────────────────────────────────────────────

const PAL_FACTORS: Record<ActivityLevel, number> = {
  [ActivityLevel.SEDENTARY]: 1.2,
  [ActivityLevel.LIGHTLY_ACTIVE]: 1.375,
  [ActivityLevel.MODERATELY_ACTIVE]: 1.55,
  [ActivityLevel.VERY_ACTIVE]: 1.725,
  [ActivityLevel.EXTRA_ACTIVE]: 1.9,
};

/**
 * TDEE = BMR × PAL
 */
export function calcTDEE(bmr: number, activity_level: ActivityLevel): number {
  return bmr * PAL_FACTORS[activity_level];
}

// ─────────────────────────────────────────────
// 3. BODY COMPOSITION & HEALTH METRICS
// ─────────────────────────────────────────────

/**
 * Body Mass Index: BMI = W_kg / H_m²
 */
export function calcBMI(weight_kg: number, height_cm: number): number {
  const height_m = height_cm / 100;
  return weight_kg / (height_m * height_m);
}

/**
 * Relative Fat Mass (RFM) — requires waist circumference in cm.
 * Men:   RFM = 64 − (20 × H / W_waist)
 * Women: RFM = 76 − (20 × H / W_waist)
 */
export function calcRFM(
  height_cm: number,
  waist_cm: number,
  gender: Gender,
): number {
  const ratio = height_cm / waist_cm;
  return gender === Gender.MALE ? 64 - 20 * ratio : 76 - 20 * ratio;
}

/**
 * Lean Body Mass: LBM = W_kg × (1 − RFM / 100)
 * Used as input for Cunningham BMR and protein targets.
 */
export function calcLBM(weight_kg: number, rfm_percent: number): number {
  return weight_kg * (1 - rfm_percent / 100);
}

/**
 * Ideal Body Weight — Devine Formula.
 * Used as a baseline for UserGoals.target_weight.
 * Men:   IBW = 50   + 2.3 × (H_in − 60)
 * Women: IBW = 45.5 + 2.3 × (H_in − 60)
 */
export function calcIBW(height_cm: number, gender: Gender): number {
  const height_in = height_cm / 2.54;
  const base = gender === Gender.MALE ? 50 : 45.5;
  return base + 2.3 * (height_in - 60);
}

// ─────────────────────────────────────────────
// 4. MACRONUTRIENT DISTRIBUTION
// ─────────────────────────────────────────────

/** Energy density constants (kcal per gram). */
export const KCAL_PER_GRAM = {
  protein: 4,
  carbs: 4,
  fat: 9,
} as const;

/**
 * Total calories from macro grams.
 * Derived column: UserGoals.daily_calorie_target
 *   = protein*4 + carb*4 + fat*9
 */
export function calcCaloriesFromMacros({
  protein_grams,
  carb_grams,
  fat_grams,
}: MacroGrams): number {
  return (
    protein_grams * KCAL_PER_GRAM.protein +
    carb_grams * KCAL_PER_GRAM.carbs +
    fat_grams * KCAL_PER_GRAM.fat
  );
}

/**
 * Meal-level calorie total — mirrors the Meal model's stored macros.
 * Convenience wrapper over calcCaloriesFromMacros for a Meal record.
 */
export function calcMealCalories(meal: MacroGrams): number {
  return calcCaloriesFromMacros(meal);
}

/**
 * Targeted protein range based on Lean Body Mass.
 * Returns [min, max] in grams.
 * Range: 1.8 – 2.7 g per kg LBM
 */
export function calcProteinTarget(lbm_kg: number): [number, number] {
  return [lbm_kg * 1.8, lbm_kg * 2.7];
}

// ─────────────────────────────────────────────
// 5. HYDRATION & MICRONUTRIENTS
// ─────────────────────────────────────────────

/**
 * Daily baseline water intake in ml.
 * Water_ml = W_kg × 33
 * Add 350 ml for every 30 min of exercise via calcHydrationWithExercise.
 */
export function calcDailyWater(weight_kg: number): number {
  return weight_kg * 33;
}

/**
 * Adjusted daily water intake accounting for exercise.
 * @param exercise_minutes total exercise time in minutes
 */
export function calcHydrationWithExercise(
  weight_kg: number,
  exercise_minutes: number,
): number {
  return calcDailyWater(weight_kg) + Math.floor(exercise_minutes / 30) * 350;
}

/**
 * Daily fiber target in grams.
 * Fiber_g = (DailyCalories / 1000) × 14
 */
export function calcDailyFiber(daily_calories: number): number {
  return (daily_calories / 1000) * 14;
}

// ─────────────────────────────────────────────
// 6. GOAL FORECASTING & DYNAMICS
// ─────────────────────────────────────────────

/**
 * Days to reach goal weight given a daily caloric deficit.
 * D = (W_start − W_goal) × 7700 / ΔC
 * 7700 kcal ≈ 1 kg of body fat.
 */
export function calcWeightLossDays(
  start_weight_kg: number,
  goal_weight_kg: number,
  daily_deficit_kcal: number,
): number {
  if (daily_deficit_kcal <= 0) throw new Error("Deficit must be positive.");
  return ((start_weight_kg - goal_weight_kg) * 7700) / daily_deficit_kcal;
}

/**
 * Thermic Effect of Food (TEF).
 * TEF = TotalCaloriesConsumed × 0.10
 */
export function calcTEF(total_calories_consumed: number): number {
  return total_calories_consumed * 0.1;
}

// ─────────────────────────────────────────────
// 6.5. CALORIC ADJUSTMENT BASED ON GOAL & PACE
// ─────────────────────────────────────────────

/** Caloric adjustments per progress pace (kcal per day) */
const CALORIC_ADJUSTMENTS: Record<GoalType, Record<ProgressPace, number>> = {
  [GoalType.LOSE_WEIGHT]: {
    [ProgressPace.RELAXED]: -300, // ~0.25 kg/week loss
    [ProgressPace.BALANCED]: -500, // ~0.5 kg/week loss
    [ProgressPace.AGGRESSIVE]: -750, // ~0.75 kg/week loss
  },
  [GoalType.MAINTAIN]: {
    [ProgressPace.RELAXED]: 0,
    [ProgressPace.BALANCED]: 0,
    [ProgressPace.AGGRESSIVE]: 0,
  },
  [GoalType.GAIN_MUSCLE]: {
    [ProgressPace.RELAXED]: 200, // ~0.25 kg/week gain
    [ProgressPace.BALANCED]: 300, // ~0.3 kg/week gain
    [ProgressPace.AGGRESSIVE]: 500, // ~0.5 kg/week gain
  },
};

/**
 * Get caloric adjustment based on goal type and progress pace.
 */
export function getCalorieAdjustment(
  goal_type: GoalType,
  progress_pace: ProgressPace,
): number {
  return CALORIC_ADJUSTMENTS[goal_type]?.[progress_pace] ?? 0;
}

// ─────────────────────────────────────────────
// 6.6. MACRO DISTRIBUTION BY DIETARY TYPE
// ─────────────────────────────────────────────

/**
 * Macro ratios (% of total calories) by dietary type.
 * Format: { protein%, fat%, carbs% }
 */
const MACRO_RATIOS: Record<
  DietaryType,
  { protein: number; fat: number; carbs: number }
> = {
  [DietaryType.MEDITERRANEAN]: {
    protein: 25, // Moderate protein from fish, legumes, and poultry
    fat: 35, // Higher fat from olive oil and nuts
    carbs: 40,
  },
  [DietaryType.BALANCED]: {
    protein: 30, // Standard balanced distribution
    fat: 30,
    carbs: 40,
  },
  [DietaryType.VEGAN]: {
    protein: 22, // Lowest protein (reliance on plant-based)
    fat: 25,
    carbs: 53,
  },
  [DietaryType.PESCATARIAN]: {
    protein: 28, // Higher protein from fish and seafood
    fat: 30,
    carbs: 42,
  },
  [DietaryType.KETO]: {
    protein: 25,
    fat: 70, // High fat for ketosis
    carbs: 5,
  },
};

/**
 * Calculate macro targets based on profile, goals, and dietary preferences.
 *
 * @param weight_kg Current weight in kg
 * @param height_cm Height in cm
 * @param age_years Age in years
 * @param gender User gender
 * @param activity_level Activity level
 * @param goal_type Weight goal (LOSE_WEIGHT, MAINTAIN, GAIN_MUSCLE)
 * @param progress_pace How fast to reach goal (RELAXED, BALANCED, AGGRESSIVE)
 * @param dietary_type Dietary preference (affects macro distribution)
 * @param target_weight Optional target weight (if set, affects base calculation)
 * @returns MacroGrams with daily targets
 */
export function calcDefaultMacroTargets(
  weight_kg: number,
  height_cm: number,
  age_years: number,
  gender: Gender,
  activity_level: ActivityLevel,
  goal_type: GoalType,
  progress_pace: ProgressPace,
  dietary_type: DietaryType,
  target_weight?: number,
): MacroGrams {
  // 1. Calculate TDEE
  const bmr = calcBMR_MifflinStJeor(weight_kg, height_cm, age_years, gender);
  const tdee = calcTDEE(bmr, activity_level);

  // 2. Apply caloric adjustment based on goal and pace
  const calorie_adjustment = getCalorieAdjustment(goal_type, progress_pace);
  const target_calories = tdee + calorie_adjustment;

  // 3. Get macro ratios for dietary type
  const ratios = MACRO_RATIOS[dietary_type];

  // 4. Calculate macro grams from calorie targets and ratios
  const protein_grams = Math.round(
    (target_calories * ratios.protein) / 100 / KCAL_PER_GRAM.protein,
  );
  const fat_grams = Math.round(
    (target_calories * ratios.fat) / 100 / KCAL_PER_GRAM.fat,
  );
  const carb_grams = Math.round(
    (target_calories * ratios.carbs) / 100 / KCAL_PER_GRAM.carbs,
  );

  return {
    protein_grams,
    carb_grams,
    fat_grams,
  };
}

// ─────────────────────────────────────────────
// 7. DERIVED DB COLUMN HELPERS
// ─────────────────────────────────────────────

/**
 * UserGoals.daily_calorie_target
 * Stored as a convenience cache; always derived from macro targets.
 */
export function deriveGoalCalorieTarget(goals: {
  daily_protein_target: number;
  daily_carb_target: number;
  daily_fat_target: number;
}): number {
  return calcCaloriesFromMacros({
    protein_grams: goals.daily_protein_target,
    carb_grams: goals.daily_carb_target,
    fat_grams: goals.daily_fat_target,
  });
}

/**
 * MealIngredient.calories_contribution
 * Pre-calculated at insert/update time to avoid runtime joins.
 * calories = (quantity_in_grams / 100) × calories_per_100g
 */
export function deriveMealIngredientCalories(
  quantity_grams: number,
  calories_per_100g: number,
): number {
  return (quantity_grams / 100) * calories_per_100g;
}

/**
 * MealIngredient.protein_contribution
 */
export function deriveMealIngredientProtein(
  quantity_grams: number,
  protein_per_100g: number,
): number {
  return (quantity_grams / 100) * protein_per_100g;
}

/**
 * MealIngredient.carb_contribution
 */
export function deriveMealIngredientCarbs(
  quantity_grams: number,
  carbs_per_100g: number,
): number {
  return (quantity_grams / 100) * carbs_per_100g;
}

/**
 * MealIngredient.fat_contribution
 */
export function deriveMealIngredientFat(
  quantity_grams: number,
  fat_per_100g: number,
): number {
  return (quantity_grams / 100) * fat_per_100g;
}

/**
 * DailyLog totals — call after any DailyLogMeal or DailyLogIngredient change.
 * Aggregates all meal entries (respecting portion_multiplier) into the
 * cached DailyLog.total_* columns.
 */
export function deriveDailyLogTotals(
  meals: Array<{
    protein_grams: number;
    carb_grams: number;
    fat_grams: number;
    portion_multiplier: number;
  }>,
): {
  total_calories: number;
  total_protein: number;
  total_carbs: number;
  total_fat: number;
} {
  let total_protein = 0;
  let total_carbs = 0;
  let total_fat = 0;

  for (const m of meals) {
    total_protein += m.protein_grams * m.portion_multiplier;
    total_carbs += m.carb_grams * m.portion_multiplier;
    total_fat += m.fat_grams * m.portion_multiplier;
  }

  const total_calories = calcCaloriesFromMacros({
    protein_grams: total_protein,
    carb_grams: total_carbs,
    fat_grams: total_fat,
  });

  return { total_calories, total_protein, total_carbs, total_fat };
}

/**
 * Helper: derive a user's age in years from date_of_birth.
 * Used wherever age_years is needed for BMR calculations.
 */
export function deriveAge(date_of_birth: Date): number {
  const today = new Date();
  let age = today.getFullYear() - date_of_birth.getFullYear();
  const monthDiff = today.getMonth() - date_of_birth.getMonth();
  if (
    monthDiff < 0 ||
    (monthDiff === 0 && today.getDate() < date_of_birth.getDate())
  ) {
    age--;
  }
  return age;
}

// Body Measurements

export interface BodyMeasurementInput {
  weight_kg: number;
  height_cm: number;
  age_years: number;
  gender: Gender;
  activity_level: ActivityLevel;
  waist_cm?: number; // required for RFM, LBM
}

export interface BodyMeasurementResult {
  // Always computed
  bmi: number;
  bmr: number;
  tdee: number;
  ibw_kg: number;

  // Requires waist_cm
  rfm: number | null;
  lbm_kg: number | null;
}

export function computeBodyMeasurements({
  weight_kg,
  height_cm,
  age_years,
  gender,
  activity_level,
  waist_cm,
}: BodyMeasurementInput): BodyMeasurementResult {
  const bmi = calcBMI(weight_kg, height_cm);

  const bmr = calcBMR_MifflinStJeor(weight_kg, height_cm, age_years, gender);

  const tdee = calcTDEE(bmr, activity_level);

  const ibw_kg = calcIBW(height_cm, gender);

  // Requires waist_cm

  let rfm: number | null = null;
  let lbm_kg: number | null = null;

  if (waist_cm != null) {
    rfm = calcRFM(height_cm, waist_cm, gender);
    lbm_kg = calcLBM(weight_kg, rfm);
  }

  return {
    bmi,
    rfm,
    lbm_kg,
    bmr,
    tdee,
    ibw_kg,
  };
}

// ─────────────────────────────────────────────
// BMR METHOD SELECTION
// ─────────────────────────────────────────────

/**
 * Estimated body fat % from body type when waist_cm is unavailable.
 * Used as a fallback to enable Cunningham BMR without a tape measure.
 */
const BODY_TYPE_FAT_ESTIMATE: Record<BodyType, Record<Gender, number>> = {
  [BodyType.LEAN]:       { [Gender.MALE]: 12, [Gender.FEMALE]: 20 },
  [BodyType.AVERAGE]:    { [Gender.MALE]: 20, [Gender.FEMALE]: 28 },
  [BodyType.OVERWEIGHT]: { [Gender.MALE]: 30, [Gender.FEMALE]: 38 },
};

/**
 * Selects the best available BMR and returns it alongside the TDEE.
 *
 * Priority:
 *   1. waist_cm provided  → RFM → LBM → Cunningham (most accurate)
 *   2. body_type provided → estimated body fat → LBM → Cunningham
 *   3. Neither            → Mifflin-St Jeor (formula fallback)
 */
export function selectBMR(
  weight_kg: number,
  height_cm: number,
  age_years: number,
  gender: Gender,
  activity_level: ActivityLevel,
  waist_cm?: number | null,
  body_type?: BodyType | null,
): { bmr: number; tdee: number; lbm_kg: number | null } {
  let bmr: number;
  let lbm_kg: number | null = null;

  if (waist_cm != null) {
    const rfm = calcRFM(height_cm, waist_cm, gender);
    lbm_kg = calcLBM(weight_kg, rfm);
    bmr = calcBMR_Cunningham(lbm_kg);
  } else if (body_type != null) {
    const fat_pct = BODY_TYPE_FAT_ESTIMATE[body_type][gender];
    lbm_kg = calcLBM(weight_kg, fat_pct);
    bmr = calcBMR_Cunningham(lbm_kg);
  } else {
    bmr = calcBMR_MifflinStJeor(weight_kg, height_cm, age_years, gender);
  }

  return { bmr, tdee: calcTDEE(bmr, activity_level), lbm_kg };
}

// ─────────────────────────────────────────────
// ADAPTATION HELPERS
// ─────────────────────────────────────────────

/**
 * Calculates how confident we are in the current calorie target (0–100).
 * Grows with total days logged and streak length.
 */
export function calcAdaptationConfidence(
  total_logged_days: number,
  streak_days: number,
): number {
  const base = Math.min(70, (total_logged_days / 30) * 70);
  const streak_bonus = Math.min(30, (streak_days / 14) * 30);
  return Math.round(base + streak_bonus);
}

/**
 * Back-calculates actual TDEE from logged calories and weight change.
 * actual_TDEE = avg_daily_calories + (weight_change_kg × 7700 / days)
 * Positive weight_change = gained weight; negative = lost weight.
 */
export function calcActualTDEE(
  avg_daily_calories: number,
  weight_change_kg: number,
  days: number,
): number {
  return avg_daily_calories + (weight_change_kg * 7700) / days;
}

/**
 * Detects a weight plateau: weight variance < threshold over the window.
 * Returns true if the user's weight has not meaningfully changed.
 */
export function detectPlateau(
  weights: number[],
  threshold_kg: number = 0.5,
): boolean {
  if (weights.length < 7) return false;
  const min = Math.min(...weights);
  const max = Math.max(...weights);
  return max - min < threshold_kg;
}
