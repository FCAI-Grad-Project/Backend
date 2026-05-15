import { db } from "../../lib/db";
import { DietaryType } from "@prisma/client";
import {
  calcActualTDEE,
  calcAdaptationConfidence,
  detectPlateau,
  getCalorieAdjustment,
  calcCaloriesFromMacros,
} from "../../utils/equations";
import { MACRO_RATIOS_PUBLIC } from "./goal.helper";

const ADAPTATION_WINDOW_DAYS = 14;
const MIN_STREAK_DAYS = 4;
const ADAPTATION_COOLDOWN_DAYS = 7;
const MAX_CORRECTION_KCAL = 300;
const PLATEAU_CONFIDENCE_THRESHOLD = 70;
const PLATEAU_WINDOW_DAYS = 21;

/**
 * Counts the current consecutive streak of days where the user logged
 * both food (total_calories > 0) and weight (current_weight not null).
 */
async function get_logging_streak(user_id: string): Promise<number> {
  const logs = await db.dailyLog.findMany({
    where: { user_id },
    orderBy: { date: "desc" },
    take: 30,
    select: { date: true, total_calories: true, current_weight: true },
  });

  let streak = 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let i = 0; i < logs.length; i++) {
    const expected = new Date(today);
    expected.setDate(today.getDate() - i);

    const log = logs[i];
    const log_date = new Date(log.date);
    log_date.setHours(0, 0, 0, 0);

    if (log_date.getTime() !== expected.getTime()) break;
    if (!log.total_calories || log.total_calories <= 0) break;
    if (log.current_weight == null) break;

    streak++;
  }

  return streak;
}

/**
 * Returns how many days in the past N days had food + weight logged.
 */
async function get_logged_days_count(
  user_id: string,
  window_days: number,
): Promise<number> {
  const since = new Date();
  since.setDate(since.getDate() - window_days);

  return db.dailyLog.count({
    where: {
      user_id,
      date: { gte: since },
      total_calories: { gt: 0 },
      current_weight: { not: null },
    },
  });
}

/**
 * Core adaptation logic. Call this after any food or weight log entry.
 * Silently skips if eligibility conditions are not met.
 */
export async function maybe_adapt_goals(user_id: string): Promise<void> {
  const goals = await db.userGoals.findUnique({ where: { user_id } });
  if (!goals || goals.tdee_estimate == null) return;

  // ── Cooldown check ──
  if (goals.last_adapted_at) {
    const days_since = Math.floor(
      (Date.now() - goals.last_adapted_at.getTime()) / 86_400_000,
    );
    if (days_since < ADAPTATION_COOLDOWN_DAYS) return;
  }

  // ── Streak + data sufficiency check ──
  const [streak, logged_days] = await Promise.all([
    get_logging_streak(user_id),
    get_logged_days_count(user_id, ADAPTATION_WINDOW_DAYS),
  ]);

  if (streak < MIN_STREAK_DAYS) return;
  if (logged_days < ADAPTATION_WINDOW_DAYS * 0.7) return;

  // ── Gather window data ──
  const since = new Date();
  since.setDate(since.getDate() - ADAPTATION_WINDOW_DAYS);

  const window_logs = await db.dailyLog.findMany({
    where: {
      user_id,
      date: { gte: since },
      total_calories: { gt: 0 },
      current_weight: { not: null },
    },
    orderBy: { date: "asc" },
    select: { total_calories: true, current_weight: true },
  });

  if (window_logs.length < 2) return;

  const avg_calories =
    window_logs.reduce((sum, l) => sum + l.total_calories, 0) /
    window_logs.length;

  const first_weight = window_logs[0].current_weight!;
  const last_weight = window_logs[window_logs.length - 1].current_weight!;
  const weight_change = last_weight - first_weight;

  // ── Calculate actual TDEE and correction ──
  const actual_tdee = calcActualTDEE(avg_calories, weight_change, window_logs.length);
  const raw_correction = actual_tdee - goals.tdee_estimate;
  const correction = Math.max(
    -MAX_CORRECTION_KCAL,
    Math.min(MAX_CORRECTION_KCAL, raw_correction),
  );

  if (Math.abs(correction) < 50) return; // not worth updating for tiny adjustments

  const new_tdee = goals.tdee_estimate + correction;

  // ── Redistribute new TDEE into macros ──
  const dietary_type = (goals.dietary_type ?? DietaryType.BALANCED) as DietaryType;
  const goal_type = goals.goal_type;
  const profile = await db.userProfile.findUnique({ where: { user_id } });
  const progress_pace = profile?.progress_pace;

  const goal_adjustment =
    goal_type && progress_pace
      ? getCalorieAdjustment(goal_type, progress_pace)
      : 0;

  const new_target_calories = new_tdee + goal_adjustment;
  const ratios = MACRO_RATIOS_PUBLIC[dietary_type];

  const daily_protein_target = Math.round(
    (new_target_calories * ratios.protein) / 100 / 4,
  );
  const daily_fat_target = Math.round(
    (new_target_calories * ratios.fat) / 100 / 9,
  );
  const daily_carb_target = Math.round(
    (new_target_calories * ratios.carbs) / 100 / 4,
  );
  const daily_calorie_target = calcCaloriesFromMacros({
    protein_grams: daily_protein_target,
    carb_grams: daily_carb_target,
    fat_grams: daily_fat_target,
  });

  const new_confidence = calcAdaptationConfidence(logged_days, streak);
  const new_offset = (goals.adaptation_offset ?? 0) + correction;

  // ── Plateau detection (only when sufficiently confident) ──
  let plateau_detected_at = goals.plateau_detected_at;
  if (new_confidence >= PLATEAU_CONFIDENCE_THRESHOLD && goal_type !== "MAINTAIN") {
    const plateau_since = new Date();
    plateau_since.setDate(plateau_since.getDate() - PLATEAU_WINDOW_DAYS);

    const recent_weights = await db.dailyLog.findMany({
      where: {
        user_id,
        date: { gte: plateau_since },
        current_weight: { not: null },
      },
      orderBy: { date: "asc" },
      select: { current_weight: true },
    });

    const weight_series = recent_weights.map((l) => l.current_weight!);
    const is_plateau = detectPlateau(weight_series);

    plateau_detected_at = is_plateau ? (goals.plateau_detected_at ?? new Date()) : null;
  }

  await db.userGoals.update({
    where: { user_id },
    data: {
      tdee_estimate: new_tdee,
      daily_calorie_target: new_target_calories,
      daily_protein_target,
      daily_carb_target,
      daily_fat_target,
      adaptation_confidence: new_confidence,
      last_adapted_at: new Date(),
      adaptation_offset: new_offset,
      plateau_detected_at,
    },
  });
}

/**
 * Returns how many consecutive days remain before the next adaptation
 * is eligible (null if already eligible).
 */
export function days_until_next_adaptation(
  last_adapted_at: Date | null,
): number | null {
  if (!last_adapted_at) return null;
  const days_since = Math.floor(
    (Date.now() - last_adapted_at.getTime()) / 86_400_000,
  );
  const remaining = ADAPTATION_COOLDOWN_DAYS - days_since;
  return remaining > 0 ? remaining : null;
}
