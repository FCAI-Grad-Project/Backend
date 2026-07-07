import { DietaryType, GoalType } from "../../models/enums";
import type * as goalDto from "../../models/DTOs/goals.types";
import type * as setupDto from "../../models/DTOs/setup.types";
import { ConflictError, NotFoundError } from "../../errors/app.error";
import {
  calcDefaultMacroTargets,
  deriveGoalCalorieTarget,
  deriveAge,
  selectBMR,
  getCalorieAdjustment,
} from "../../utils/equations";
import { MACRO_RATIOS_PUBLIC } from "./goal.helper";
import { days_until_next_adaptation } from "./adaptation.service";
import type { IGoalRepository } from "../../repositories/interfaces/IGoalRepository";
import type { INotificationService } from "../../interfaces/INotificationService";
import logger from "../../utils/logger";

export class GoalService {
  constructor(
    private repo: IGoalRepository,
    private notifications: INotificationService,
  ) {}

  private async recalc_macros(
    user_id: string,
    goal_type: GoalType,
    dietary_type: DietaryType,
  ) {
    const { profile, goals } = await this.repo.findProfileAndGoals(user_id);
    if (!profile) return null;

    const age = deriveAge(profile.date_of_birth);
    const tdee_estimate =
      goals?.tdee_estimate ??
      selectBMR(profile.weight, profile.height, age, profile.gender, profile.activity_level).tdee;

    const ratios = MACRO_RATIOS_PUBLIC[dietary_type];
    const goal_adjustment = getCalorieAdjustment(goal_type, profile.progress_pace);
    const target_calories = tdee_estimate + goal_adjustment;

    const daily_protein_target = Math.round((target_calories * ratios.protein) / 100 / 4);
    const daily_fat_target     = Math.round((target_calories * ratios.fat)     / 100 / 9);
    const daily_carb_target    = Math.round((target_calories * ratios.carbs)   / 100 / 4);
    const daily_calorie_target = deriveGoalCalorieTarget({
      daily_protein_target,
      daily_carb_target,
      daily_fat_target,
    });

    return { tdee_estimate, daily_protein_target, daily_carb_target, daily_fat_target, daily_calorie_target };
  }

  async setupProfile(user_id: string, payload: setupDto.SetupProfileRequest): Promise<setupDto.SetupProfileResponse> {
    const exists = await this.repo.profileExists(user_id);
    if (exists) {
      throw new ConflictError(
        "Profile already set up. Use the update endpoints to make changes.",
      );
    }

    const date_of_birth = new Date(payload.date_of_birth);
    const age = deriveAge(date_of_birth);

    const { tdee: tdee_estimate } = selectBMR(
      payload.weight,
      payload.height,
      age,
      payload.gender as any,
      payload.activity_level as any,
    );

    const dietary_type = payload.dietary_type as DietaryType;
    const goal_type: GoalType =
      payload.target_weight != null
        ? payload.target_weight < payload.weight
          ? GoalType.LOSE_WEIGHT
          : payload.target_weight > payload.weight
            ? GoalType.GAIN_MUSCLE
            : GoalType.MAINTAIN
        : payload.goal_type as GoalType;
    const progress_pace = payload.progress_pace as any;

    const ratios = MACRO_RATIOS_PUBLIC[dietary_type];
    const goal_adjustment  = getCalorieAdjustment(goal_type, progress_pace);
    const target_calories  = tdee_estimate + goal_adjustment;

    const daily_protein_target = Math.round((target_calories * ratios.protein) / 100 / 4);
    const daily_fat_target     = Math.round((target_calories * ratios.fat)     / 100 / 9);
    const daily_carb_target    = Math.round((target_calories * ratios.carbs)   / 100 / 4);
    const daily_calorie_target = deriveGoalCalorieTarget({
      daily_protein_target,
      daily_carb_target,
      daily_fat_target,
    });
    const WATER_GOAL_ML_PER_KG = 35;
    const { profile, goals } = await this.repo.setupProfile({
      user_id,
      name: payload.name,
      gender: payload.gender,
      date_of_birth,
      height: payload.height,
      weight: payload.weight,
      waist_cm: payload.waist_cm ?? undefined,
      activity_level: payload.activity_level,
      progress_pace,
      cooking_skill: payload.cooking_skill,
      body_type: payload.body_type ?? undefined,
      time_zone: payload.time_zone,
      goal_type,
      dietary_type,
      target_weight: payload.target_weight,
      start_weight: payload.weight,
      tdee_estimate,
      daily_calorie_target: target_calories,
      daily_protein_target,
      daily_carb_target,
      daily_fat_target,
      water_goal_ml: Math.round(payload.weight * WATER_GOAL_ML_PER_KG),
    });

    this.notifications
      .publish_reminder_preferences(user_id)
      .catch((err) =>
        logger.error(
          `Failed to publish reminder preferences for ${user_id}: ${err}`,
        ),
      );

    return {
      profile: {
        name: profile.name,
        gender: profile.gender,
        height: profile.height,
        weight: profile.weight,
        activity_level: profile.activity_level,
        progress_pace: profile.progress_pace,
        time_zone: profile.time_zone,
      },
      goals: {
        daily_calorie_target,
        daily_protein_target,
        daily_carb_target,
        daily_fat_target,
        tdee_estimate,
        goal_type: goals.goal_type!,
        dietary_type: goals.dietary_type!,
        adaptation_confidence: 0,
      },
    };
  }

  async getGoals(user_id: string) {
    const goals = await this.repo.findGoals(user_id);
    if (!goals) throw new NotFoundError("User goals not found");
    return goals;
  }

  async updateGoals(user_id: string, payload: goalDto.UpdateUserGoalsRequest) {
    const { goals: existing, profile: userProfile } = await this.repo.findProfileAndGoals(user_id);

    if (!existing) throw new NotFoundError("User goals not found");
    if (!userProfile) throw new NotFoundError("User profile not found");

    const derivedGoalType: GoalType | null =
      payload.target_weight != null
        ? payload.target_weight < userProfile.weight
          ? GoalType.LOSE_WEIGHT
          : payload.target_weight > userProfile.weight
            ? GoalType.GAIN_MUSCLE
            : GoalType.MAINTAIN
        : null;

    const resolvedGoalType = (payload.goal_type as GoalType | undefined) ?? derivedGoalType ?? (existing.goal_type as GoalType);
    const goal_or_diet_changed =
      resolvedGoalType !== existing.goal_type || payload.dietary_type !== undefined;

    let macro_update: Record<string, any> = {};

    if (goal_or_diet_changed) {
      const new_dietary_type = (payload.dietary_type ?? existing.dietary_type) as DietaryType;
      if (resolvedGoalType && new_dietary_type) {
        const recalc = await this.recalc_macros(user_id, resolvedGoalType, new_dietary_type);
        if (recalc) macro_update = recalc;
      }
    } else if (
      payload.daily_protein_target !== undefined ||
      payload.daily_carb_target    !== undefined ||
      payload.daily_fat_target     !== undefined
    ) {
      const new_macros = {
        daily_protein_target: payload.daily_protein_target ?? existing.daily_protein_target,
        daily_carb_target:    payload.daily_carb_target    ?? existing.daily_carb_target,
        daily_fat_target:     payload.daily_fat_target     ?? existing.daily_fat_target,
      };
      macro_update = {
        ...new_macros,
        daily_calorie_target: deriveGoalCalorieTarget(new_macros),
      };
    }

    const target_weight_changed = payload.target_weight !== undefined && payload.target_weight !== existing.target_weight;
    const goal_type_changed = resolvedGoalType !== existing.goal_type;
    const resolved_start_weight = (target_weight_changed || goal_type_changed) ? userProfile.weight : undefined;

    return this.repo.updateGoals(user_id, {
      ...(resolvedGoalType !== existing.goal_type && { goal_type: resolvedGoalType }),
      ...(payload.target_weight   !== undefined  && { target_weight:  payload.target_weight }),
      ...(resolved_start_weight   !== undefined  && { start_weight:   resolved_start_weight }),
      ...(payload.dietary_type    !== undefined  && { dietary_type:   payload.dietary_type as unknown as DietaryType }),
      ...macro_update,
    } as any);
  }

  async recalculateGoals(user_id: string) {
    const { profile: userProfile, goals } = await this.repo.findProfileAndGoals(user_id);

    if (!userProfile) throw new NotFoundError("User profile not found");
    if (!goals) throw new NotFoundError("User goals not found");

    const age = deriveAge(userProfile.date_of_birth);
    const recalculatedMacros = calcDefaultMacroTargets(
      userProfile.weight,
      userProfile.height,
      age,
      userProfile.gender,
      userProfile.activity_level,
      goals.goal_type  || GoalType.MAINTAIN,
      userProfile.progress_pace,
      goals.dietary_type || DietaryType.BALANCED,
    );

    const dailyCalorieTarget = deriveGoalCalorieTarget({
      daily_protein_target: recalculatedMacros.protein_grams,
      daily_carb_target:    recalculatedMacros.carb_grams,
      daily_fat_target:     recalculatedMacros.fat_grams,
    });

    return this.repo.updateGoals(user_id, {
      tdee_estimate:        recalculatedMacros.tdee_estimate,
      daily_protein_target: recalculatedMacros.protein_grams,
      daily_carb_target:    recalculatedMacros.carb_grams,
      daily_fat_target:     recalculatedMacros.fat_grams,
      daily_calorie_target: dailyCalorieTarget,
      adaptation_offset:    0,
      adaptation_confidence: 0,
      last_adapted_at:      null,
      plateau_detected_at:  null,
    } as any);
  }

  async getGoalsStatus(user_id: string) {
    const [goals, recent_logs, current_weight] = await Promise.all([
      this.repo.findGoals(user_id),
      this.repo.getRecentLogs(user_id, 30),
      this.repo.findLatestWeight(user_id),
    ]);
    if (!goals) throw new NotFoundError("User goals not found");

    let streak = 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let i = 0; i < recent_logs.length; i++) {
      const log = recent_logs[i];
      if (!log) break;
      const expected = new Date(today);
      expected.setDate(today.getDate() - i);
      const log_date = new Date(log.date);
      log_date.setHours(0, 0, 0, 0);
      if (log_date.getTime() !== expected.getTime()) break;
      if (!log.total_calories || log.total_calories <= 0) break;
      if (log.measurement_id == null) break;
      streak++;
    }

    const plateau_detected = goals.plateau_detected_at != null;
    const goal_type = (goals.goal_type as string | null) ?? null;
    const target_weight = goals.target_weight ?? null;
    const start_weight  = goals.start_weight  ?? null;

    let goal_progress_pct: number | null = null;
    if (
      goal_type !== "MAINTAIN" &&
      start_weight !== null &&
      target_weight !== null &&
      current_weight !== null &&
      start_weight !== target_weight
    ) {
      const raw = ((start_weight - current_weight) / (start_weight - target_weight)) * 100;
      goal_progress_pct = Math.min(100, Math.max(0, Math.round(raw)));
    }

    let status_label: string | null = null;
    if (goal_type === "MAINTAIN") {
      status_label = "Maintaining well!";
    } else if (goal_progress_pct !== null) {
      if (plateau_detected)         status_label = "Plateau detected";
      else if (goal_progress_pct >= 80) status_label = "Almost there!";
      else if (goal_progress_pct >= 50) status_label = "You're on track!";
      else if (goal_progress_pct >= 20) status_label = "Good progress!";
      else                              status_label = "Keep going!";
    }

    return {
      goal_type,
      current_weight,
      target_weight,
      goal_progress_pct,
      status_label,
      tdee_estimate:              goals.tdee_estimate    ?? null,
      daily_calorie_target:       goals.daily_calorie_target ?? null,
      adaptation_confidence:      goals.adaptation_confidence,
      last_adapted_at:            goals.last_adapted_at  ?? null,
      adaptation_offset:          goals.adaptation_offset ?? null,
      plateau_detected,
      streak_days:                streak,
      days_until_next_adaptation: days_until_next_adaptation(goals.last_adapted_at ?? null),
    };
  }
}
