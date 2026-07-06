import { describe, it, expect } from "bun:test";
import {
  ActivityLevel,
  Gender,
  GoalType,
  ProgressPace,
  DietaryType,
} from "../../models/enums";
import {
  calcBMR_MifflinStJeor,
  calcBMR_Cunningham,
  calcTDEE,
  calcBMI,
  calcRFM,
  calcLBM,
  calcIBW,
  calcCaloriesFromMacros,
  calcMealCalories,
  getCalorieAdjustment,
  calcDefaultMacroTargets,
  deriveGoalCalorieTarget,
  deriveMealIngredientCalories,
  deriveMealIngredientProtein,
  deriveMealIngredientCarbs,
  deriveMealIngredientFat,
  deriveDailyLogTotals,
  calcAdaptationConfidence,
  calcActualTDEE,
  detectPlateau,
  calcWeightLossDays,
  deriveAge,
  calcDailyWater,
  calcHydrationWithExercise,
  calcDailyFiber,
  calcTEF,
} from "../equations";

// ---------------------------------------------
// BMR
// ---------------------------------------------

describe("calcBMR_MifflinStJeor", () => {
  // Male:   10×70 + 6.25×170 − 5×25 + 5  = 700 + 1062.5 − 125 + 5 = 1642.5
  it("returns correct BMR for male", () => {
    expect(calcBMR_MifflinStJeor(70, 170, 25, Gender.MALE)).toBeCloseTo(1642.5, 1);
  });

  // Female: 10×60 + 6.25×165 − 5×30 − 161 = 600 + 1031.25 − 150 − 161 = 1320.25
  it("returns correct BMR for female", () => {
    expect(calcBMR_MifflinStJeor(60, 165, 30, Gender.FEMALE)).toBeCloseTo(1320.25, 1);
  });

  it("male BMR is always 166 higher than female with identical inputs", () => {
    const male = calcBMR_MifflinStJeor(70, 170, 25, Gender.MALE);
    const female = calcBMR_MifflinStJeor(70, 170, 25, Gender.FEMALE);
    // +5 vs −161 → difference = 166
    expect(male - female).toBeCloseTo(166, 1);
  });

  it("increases with weight", () => {
    const lighter = calcBMR_MifflinStJeor(60, 170, 25, Gender.MALE);
    const heavier = calcBMR_MifflinStJeor(80, 170, 25, Gender.MALE);
    expect(heavier).toBeGreaterThan(lighter);
  });

  it("decreases with age", () => {
    const younger = calcBMR_MifflinStJeor(70, 170, 20, Gender.MALE);
    const older = calcBMR_MifflinStJeor(70, 170, 40, Gender.MALE);
    expect(older).toBeLessThan(younger);
  });
});

describe("calcBMR_Cunningham", () => {
  // 500 + 22×70 = 500 + 1540 = 2040
  it("returns 500 + 22 × lbm", () => {
    expect(calcBMR_Cunningham(70)).toBe(2040);
  });

  it("scales linearly with lean body mass", () => {
    expect(calcBMR_Cunningham(0)).toBe(500);
    expect(calcBMR_Cunningham(50)).toBe(1600);
  });
});

// ---------------------------------------------
// TDEE
// ---------------------------------------------

describe("calcTDEE", () => {
  const bmr = 1642.5;

  // Expected = bmr × PAL_FACTOR
  const cases: [ActivityLevel, number][] = [
    [ActivityLevel.SEDENTARY,         1642.5 * 1.2],
    [ActivityLevel.LIGHTLY_ACTIVE,    1642.5 * 1.375],
    [ActivityLevel.MODERATELY_ACTIVE, 1642.5 * 1.55],
    [ActivityLevel.VERY_ACTIVE,       1642.5 * 1.725],
    [ActivityLevel.EXTRA_ACTIVE,      1642.5 * 1.9],
  ];

  it.each(cases)("activity level %s → %f kcal", (level, expected) => {
    expect(calcTDEE(bmr, level)).toBeCloseTo(expected, 0);
  });

  it("higher activity always yields higher TDEE", () => {
    expect(calcTDEE(bmr, ActivityLevel.EXTRA_ACTIVE))
      .toBeGreaterThan(calcTDEE(bmr, ActivityLevel.SEDENTARY));
  });
});

// ---------------------------------------------
// BODY COMPOSITION
// ---------------------------------------------

describe("calcBMI", () => {
  // 70 / 1.7² = 70 / 2.89 ≈ 24.22
  it("returns weight / height_m²", () => {
    expect(calcBMI(70, 170)).toBeCloseTo(24.22, 1);
  });

  it("increases when weight increases", () => {
    expect(calcBMI(90, 170)).toBeGreaterThan(calcBMI(70, 170));
  });
});

describe("calcRFM", () => {
  // Male:   64 − 20×(170/80) = 64 − 42.5 = 21.5
  it("returns correct RFM for male", () => {
    expect(calcRFM(170, 80, Gender.MALE)).toBeCloseTo(21.5, 1);
  });

  // Female: 76 − 20×(165/75) = 76 − 44 = 32
  it("returns correct RFM for female", () => {
    expect(calcRFM(165, 75, Gender.FEMALE)).toBeCloseTo(32, 1);
  });

  it("female RFM is always 12 higher than male with same height/waist", () => {
    const m = calcRFM(170, 80, Gender.MALE);
    const f = calcRFM(170, 80, Gender.FEMALE);
    expect(f - m).toBeCloseTo(12, 1);
  });
});

describe("calcLBM", () => {
  // weight=80, rfm=21.5 → 80 × (1 − 0.215) = 80 × 0.785 = 62.8
  it("returns weight × (1 − rfm / 100)", () => {
    expect(calcLBM(80, 21.5)).toBeCloseTo(62.8, 1);
  });

  it("LBM equals weight when RFM is 0", () => {
    expect(calcLBM(80, 0)).toBe(80);
  });
});

describe("calcIBW", () => {
  // Male 170cm: height_in = 170/2.54 ≈ 66.929, IBW = 50 + 2.3×(66.929−60) ≈ 65.94
  it("returns correct IBW for male", () => {
    expect(calcIBW(170, Gender.MALE)).toBeCloseTo(65.94, 0);
  });

  // Female 160cm: height_in = 160/2.54 ≈ 62.992, IBW = 45.5 + 2.3×2.992 ≈ 52.38
  it("returns correct IBW for female", () => {
    expect(calcIBW(160, Gender.FEMALE)).toBeCloseTo(52.38, 0);
  });

  it("male IBW is higher than female IBW at same height", () => {
    expect(calcIBW(170, Gender.MALE)).toBeGreaterThan(calcIBW(170, Gender.FEMALE));
  });
});

// ---------------------------------------------
// CALORIES FROM MACROS
// ---------------------------------------------

describe("calcCaloriesFromMacros", () => {
  // 150×4 + 200×4 + 60×9 = 600 + 800 + 540 = 1940
  it("returns protein×4 + carb×4 + fat×9", () => {
    expect(
      calcCaloriesFromMacros({ protein_grams: 150, carb_grams: 200, fat_grams: 60 }),
    ).toBe(1940);
  });

  it("returns 0 for zero macros", () => {
    expect(
      calcCaloriesFromMacros({ protein_grams: 0, carb_grams: 0, fat_grams: 0 }),
    ).toBe(0);
  });

  it("fat contributes 9 kcal/g (more than protein/carb at 4 kcal/g)", () => {
    const proteinOnly = calcCaloriesFromMacros({ protein_grams: 9, carb_grams: 0, fat_grams: 0 });
    const fatOnly     = calcCaloriesFromMacros({ protein_grams: 0, carb_grams: 0, fat_grams: 9 });
    expect(fatOnly).toBeGreaterThan(proteinOnly);
    expect(fatOnly).toBe(81);   // 9×9
    expect(proteinOnly).toBe(36); // 9×4
  });
});

describe("calcMealCalories", () => {
  it("delegates to calcCaloriesFromMacros", () => {
    expect(
      calcMealCalories({ protein_grams: 50, carb_grams: 100, fat_grams: 20 }),
    ).toBe(50 * 4 + 100 * 4 + 20 * 9);
  });
});

// ---------------------------------------------
// CALORIC ADJUSTMENT
// ---------------------------------------------

describe("getCalorieAdjustment", () => {
  const cases: [GoalType, ProgressPace, number][] = [
    [GoalType.LOSE_WEIGHT,  ProgressPace.RELAXED,    -300],
    [GoalType.LOSE_WEIGHT,  ProgressPace.BALANCED,   -500],
    [GoalType.LOSE_WEIGHT,  ProgressPace.AGGRESSIVE, -750],
    [GoalType.MAINTAIN,     ProgressPace.RELAXED,       0],
    [GoalType.MAINTAIN,     ProgressPace.BALANCED,      0],
    [GoalType.MAINTAIN,     ProgressPace.AGGRESSIVE,    0],
    [GoalType.GAIN_MUSCLE,  ProgressPace.RELAXED,     200],
    [GoalType.GAIN_MUSCLE,  ProgressPace.BALANCED,    300],
    [GoalType.GAIN_MUSCLE,  ProgressPace.AGGRESSIVE,  500],
  ];

  it.each(cases)("%s + %s → %i kcal adjustment", (goal, pace, expected) => {
    expect(getCalorieAdjustment(goal, pace)).toBe(expected);
  });

  it("MAINTAIN is always 0 regardless of pace", () => {
    expect(getCalorieAdjustment(GoalType.MAINTAIN, ProgressPace.AGGRESSIVE)).toBe(0);
  });
});

// ---------------------------------------------
// MACRO TARGETS (end-to-end)
// ---------------------------------------------

describe("calcDefaultMacroTargets", () => {
  // Profile: 70kg 170cm 25yo MALE SEDENTARY | LOSE_WEIGHT RELAXED BALANCED
  // BMR = 1642.5, TDEE = 1971, adj = −300, target = 1671
  // protein = round(1671×0.30/4) = 125, fat = round(1671×0.30/9) = 56, carb = round(1671×0.40/4) = 167
  it("returns correct macro grams for BALANCED diet + LOSE_WEIGHT + RELAXED", () => {
    const result = calcDefaultMacroTargets(
      70, 170, 25, Gender.MALE, ActivityLevel.SEDENTARY,
      GoalType.LOSE_WEIGHT, ProgressPace.RELAXED, DietaryType.BALANCED,
    );
    expect(result.protein_grams).toBe(125);
    expect(result.fat_grams).toBe(56);
    expect(result.carb_grams).toBe(167);
    expect(result.tdee_estimate).toBeCloseTo(1971, 0);
  });

  it("KETO diet has fat_grams >> carb_grams (70% fat calories vs 5% carb calories)", () => {
    const result = calcDefaultMacroTargets(
      70, 170, 25, Gender.MALE, ActivityLevel.MODERATELY_ACTIVE,
      GoalType.MAINTAIN, ProgressPace.BALANCED, DietaryType.KETO,
    );
    // In kcal: fat=70%, carbs=5%. In grams, ratio = (70/9)/(5/4) ≈ 6.2×, so fat > carbs×5
    expect(result.fat_grams).toBeGreaterThan(result.carb_grams * 5);
  });

  it("GAIN_MUSCLE produces more total calories than LOSE_WEIGHT at same pace", () => {
    const lose = calcDefaultMacroTargets(
      70, 170, 25, Gender.MALE, ActivityLevel.MODERATELY_ACTIVE,
      GoalType.LOSE_WEIGHT, ProgressPace.BALANCED, DietaryType.BALANCED,
    );
    const gain = calcDefaultMacroTargets(
      70, 170, 25, Gender.MALE, ActivityLevel.MODERATELY_ACTIVE,
      GoalType.GAIN_MUSCLE, ProgressPace.BALANCED, DietaryType.BALANCED,
    );
    const loseKcal = calcCaloriesFromMacros({ protein_grams: lose.protein_grams, carb_grams: lose.carb_grams, fat_grams: lose.fat_grams });
    const gainKcal = calcCaloriesFromMacros({ protein_grams: gain.protein_grams, carb_grams: gain.carb_grams, fat_grams: gain.fat_grams });
    expect(gainKcal).toBeGreaterThan(loseKcal);
  });
});

// ---------------------------------------------
// DERIVED DB COLUMN HELPERS
// ---------------------------------------------

describe("deriveGoalCalorieTarget", () => {
  // 100×4 + 150×4 + 50×9 = 400 + 600 + 450 = 1450
  it("equals protein×4 + carb×4 + fat×9", () => {
    expect(
      deriveGoalCalorieTarget({ daily_protein_target: 100, daily_carb_target: 150, daily_fat_target: 50 }),
    ).toBe(1450);
  });
});

describe("deriveMealIngredient helpers", () => {
  // (200/100) × 300 = 600
  it("deriveMealIngredientCalories: (qty/100) × kcal", () => {
    expect(deriveMealIngredientCalories(200, 300)).toBeCloseTo(600, 1);
  });

  it("deriveMealIngredientProtein: (qty/100) × protein_per_100g", () => {
    expect(deriveMealIngredientProtein(200, 20)).toBeCloseTo(40, 1);
  });

  it("deriveMealIngredientCarbs: (qty/100) × carbs_per_100g", () => {
    expect(deriveMealIngredientCarbs(150, 40)).toBeCloseTo(60, 1);
  });

  it("deriveMealIngredientFat: (qty/100) × fat_per_100g", () => {
    expect(deriveMealIngredientFat(100, 15)).toBeCloseTo(15, 1);
  });
});

describe("deriveDailyLogTotals", () => {
  it("returns all zeros for an empty meal list", () => {
    const result = deriveDailyLogTotals([]);
    expect(result).toEqual({ total_calories: 0, total_protein: 0, total_carbs: 0, total_fat: 0 });
  });

  it("aggregates a single entry with portion 1.0", () => {
    // protein=30, carb=50, fat=10 → calories = 30×4+50×4+10×9 = 120+200+90 = 410
    const result = deriveDailyLogTotals([
      { protein_grams: 30, carb_grams: 50, fat_grams: 10, portion_multiplier: 1.0 },
    ]);
    expect(result.total_protein).toBe(30);
    expect(result.total_carbs).toBe(50);
    expect(result.total_fat).toBe(10);
    expect(result.total_calories).toBe(410);
  });

  it("respects portion_multiplier = 2.0 (doubles everything)", () => {
    const result = deriveDailyLogTotals([
      { protein_grams: 30, carb_grams: 50, fat_grams: 10, portion_multiplier: 2.0 },
    ]);
    expect(result.total_protein).toBe(60);
    expect(result.total_carbs).toBe(100);
    expect(result.total_fat).toBe(20);
    expect(result.total_calories).toBe(820);
  });

  it("sums multiple entries", () => {
    const result = deriveDailyLogTotals([
      { protein_grams: 30, carb_grams: 50, fat_grams: 10, portion_multiplier: 1.0 },
      { protein_grams: 20, carb_grams: 30, fat_grams: 5,  portion_multiplier: 1.0 },
    ]);
    expect(result.total_protein).toBe(50);
    expect(result.total_carbs).toBe(80);
    expect(result.total_fat).toBe(15);
  });
});

// ---------------------------------------------
// HYDRATION & FIBER & TEF
// ---------------------------------------------

describe("calcDailyWater", () => {
  // 70 × 33 = 2310 ml
  it("returns weight_kg × 33", () => {
    expect(calcDailyWater(70)).toBe(2310);
    expect(calcDailyWater(90)).toBe(2970);
  });
});

describe("calcHydrationWithExercise", () => {
  it("adds 350 ml per completed 30-min block", () => {
    expect(calcHydrationWithExercise(70, 0)).toBe(2310);
    expect(calcHydrationWithExercise(70, 30)).toBe(2660);
    expect(calcHydrationWithExercise(70, 60)).toBe(3010);
  });

  it("floors partial blocks (45 min = 1 block, not 1.5)", () => {
    expect(calcHydrationWithExercise(70, 45)).toBe(2660);
  });
});

describe("calcDailyFiber", () => {
  // 2000 / 1000 × 14 = 28
  it("returns (daily_calories / 1000) × 14", () => {
    expect(calcDailyFiber(2000)).toBe(28);
    expect(calcDailyFiber(3000)).toBe(42);
  });
});

describe("calcTEF", () => {
  // 2000 × 0.1 = 200
  it("returns 10% of total calories", () => {
    expect(calcTEF(2000)).toBe(200);
    expect(calcTEF(1500)).toBe(150);
  });
});

// ---------------------------------------------
// GOAL FORECASTING
// ---------------------------------------------

describe("calcWeightLossDays", () => {
  // (90−80) × 7700 / 500 = 154
  it("returns days to reach goal weight", () => {
    expect(calcWeightLossDays(90, 80, 500)).toBeCloseTo(154, 0);
  });

  it("throws when deficit is zero", () => {
    expect(() => calcWeightLossDays(90, 80, 0)).toThrow();
  });

  it("throws when deficit is negative", () => {
    expect(() => calcWeightLossDays(90, 80, -100)).toThrow();
  });
});

// ---------------------------------------------
// ADAPTATION HELPERS
// ---------------------------------------------

describe("calcAdaptationConfidence", () => {
  it("returns 0 when no days logged and no streak", () => {
    expect(calcAdaptationConfidence(0, 0)).toBe(0);
  });

  // (30,14): base=min(70,(30/30)×70)=70; bonus=min(30,(14/14)×30)=30 → 100
  it("returns 100 when both components are saturated", () => {
    expect(calcAdaptationConfidence(30, 14)).toBe(100);
  });

  // (15,7): base=min(70,35)=35; bonus=min(30,15)=15 → 50
  it("returns 50 at half saturation", () => {
    expect(calcAdaptationConfidence(15, 7)).toBe(50);
  });

  // (60,0): base=min(70,140)=70; bonus=0 → 70
  it("caps base component at 70", () => {
    expect(calcAdaptationConfidence(60, 0)).toBe(70);
  });

  it("caps streak bonus at 30", () => {
    expect(calcAdaptationConfidence(0, 100)).toBe(30);
  });

  it("never exceeds 100", () => {
    expect(calcAdaptationConfidence(1000, 1000)).toBe(100);
  });
});

describe("calcActualTDEE", () => {
  // 2000 + (−1 × 7700 / 14) = 2000 − 550 = 1450
  it("reduces TDEE estimate when user lost weight", () => {
    expect(calcActualTDEE(2000, -1, 14)).toBeCloseTo(1450, 0);
  });

  // 2000 + (1 × 7700 / 14) = 2000 + 550 = 2550
  it("increases TDEE estimate when user gained weight", () => {
    expect(calcActualTDEE(2000, 1, 14)).toBeCloseTo(2550, 0);
  });

  it("returns avg_calories unchanged when weight_change is 0", () => {
    expect(calcActualTDEE(2000, 0, 14)).toBe(2000);
  });
});

describe("detectPlateau", () => {
  it("returns false when fewer than 7 data points", () => {
    expect(detectPlateau([])).toBe(false);
    expect(detectPlateau([70, 70.1])).toBe(false);
    expect(detectPlateau([70, 70.1, 70.2, 70.0, 70.3, 70.1])).toBe(false); // 6 items
  });

  // max=70.3, min=69.9, diff=0.4 < 0.5 → plateau
  it("detects plateau when max−min < 0.5 kg over 7 values", () => {
    expect(detectPlateau([70, 70.1, 70.2, 69.9, 70.1, 70.3, 70.0])).toBe(true);
  });

  // max=78, min=70, diff=8 → no plateau
  it("returns false when weight spread exceeds threshold", () => {
    expect(detectPlateau([70, 72, 74, 75, 76, 77, 78])).toBe(false);
  });

  it("returns false when variation is exactly at threshold (0.5 kg)", () => {
    expect(detectPlateau([70, 70.5, 70.1, 70.2, 70.3, 70.4, 70.0])).toBe(false);
  });

  it("respects custom threshold", () => {
    const weights = [70, 70.1, 70.2, 69.9, 70.1, 70.3, 70.0]; // diff = 0.4
    expect(detectPlateau(weights, 0.3)).toBe(false); // threshold too tight
    expect(detectPlateau(weights, 0.5)).toBe(true);  // diff < 0.5
  });
});

// ---------------------------------------------
// AGE DERIVATION
// ---------------------------------------------

describe("deriveAge", () => {
  it("returns correct age on exact birthday", () => {
    const today = new Date();
    const dob = new Date(today);
    dob.setFullYear(today.getFullYear() - 25);
    expect(deriveAge(dob)).toBe(25);
  });

  it("returns age − 1 when birthday has not yet occurred this year", () => {
    const today = new Date();
    const dob = new Date(today);
    dob.setFullYear(today.getFullYear() - 25);
    dob.setDate(dob.getDate() + 1); // birthday is tomorrow → not yet 25
    expect(deriveAge(dob)).toBe(24);
  });

  it("returns correct age when birthday was yesterday", () => {
    const today = new Date();
    const dob = new Date(today);
    dob.setFullYear(today.getFullYear() - 25);
    dob.setDate(dob.getDate() - 1); // birthday was yesterday → already 25
    expect(deriveAge(dob)).toBe(25);
  });
});
