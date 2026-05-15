import * as goalDto from "../../models/DTOs/goals.types";
import * as setupDto from "../../models/DTOs/setup.types";
import type { Request, Response } from "express";
import { db } from "../../lib/db";
import { sendError, sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { DietaryType, GoalType } from "@prisma/client";
import {
  calcDefaultMacroTargets,
  deriveGoalCalorieTarget,
  deriveAge,
  selectBMR,
  getCalorieAdjustment,
  BodyType,
} from "../../utils/equations";
import { MACRO_RATIOS_PUBLIC } from "./goal.helper";
import { days_until_next_adaptation } from "./adaptation.service";

// ─────────────────────────────────────────────
// INTERNAL HELPER
// ─────────────────────────────────────────────

/**
 * Recalculates macros when goal_type or dietary_type changes.
 * Preserves the learned tdee_estimate — only reapplies the goal adjustment.
 */
async function recalc_macros_for_user(
  user_id: string,
  goal_type: GoalType,
  dietary_type: DietaryType,
) {
  const [profile, goals] = await Promise.all([
    db.userProfile.findUnique({ where: { user_id } }),
    db.userGoals.findUnique({ where: { user_id } }),
  ]);
  if (!profile) return null;

  const age = deriveAge(profile.date_of_birth);

  const tdee_estimate =
    goals?.tdee_estimate ??
    selectBMR(
      profile.weight,
      profile.height,
      age,
      profile.gender,
      profile.activity_level,
      profile.waist_cm,
      (profile as any).body_type as BodyType | null,
    ).tdee;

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

// ─────────────────────────────────────────────
// POST /user/profile/setup
// ─────────────────────────────────────────────

export const setupProfile = async (req: Request, res: Response) => {
  const user_id = req.user!.id;
  const payload: setupDto.SetupProfileRequest = req.body;

  try {
    const existing = await db.userProfile.findUnique({ where: { user_id } });
    if (existing) {
      return sendError({
        res,
        statusCode: StatusCodes.CONFLICT,
        message: "Profile already set up. Use the update endpoints to make changes.",
      });
    }

    const date_of_birth = new Date(payload.date_of_birth);
    const age = deriveAge(date_of_birth);

    const { tdee: tdee_estimate } = selectBMR(
      payload.weight,
      payload.height,
      age,
      payload.gender as any,
      payload.activity_level as any,
      payload.waist_cm,
      payload.body_type as BodyType | undefined,
    );

    const dietary_type = payload.dietary_type as DietaryType;
    const goal_type    = payload.goal_type as GoalType;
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

    const [profile, goals] = await db.$transaction([
      db.userProfile.create({
        data: {
          user_id,
          name: payload.name,
          gender: payload.gender as any,
          date_of_birth,
          height: payload.height,
          weight: payload.weight,
          waist_cm: payload.waist_cm,
          activity_level: payload.activity_level as any,
          progress_pace,
          cooking_skill: payload.cooking_skill as any,
          body_type: payload.body_type as any,
          time_zone: payload.time_zone,
        },
      }),
      db.userGoals.create({
        data: {
          user_id,
          goal_type,
          dietary_type,
          target_weight: payload.target_weight,
          tdee_estimate,
          daily_calorie_target: target_calories,
          daily_protein_target,
          daily_carb_target,
          daily_fat_target,
          adaptation_confidence: 0,
        },
      }),
      db.userSettings.create({
        data: {
          user_id,
          breakfast_reminder: false,
          lunch_reminder: false,
          dinner_reminder: false,
        },
      }),
    ]);

    return sendSuccess<setupDto.SetupProfileResponse>({
      res,
      statusCode: StatusCodes.CREATED,
      message: "Profile set up successfully.",
      data: {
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
      },
    });
  } catch (err) {
    return sendError({
      res,
      statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
      errors: [err as Error],
    });
  }
};

// ─────────────────────────────────────────────
// GET /me/goals
// ─────────────────────────────────────────────

export const getGoals = async (req: Request, res: Response) => {
  const userId = req.user!.id;

  try {
    const goals = await db.userGoals.findUnique({ where: { user_id: userId } });

    if (!goals) {
      return sendError({
        res,
        statusCode: StatusCodes.NOT_FOUND,
        message: "User goals not found",
      });
    }

    return sendSuccess<goalDto.GetUserGoalsResponse>({
      res,
      statusCode: StatusCodes.OK,
      data: goals as any,
    });
  } catch (err) {
    return sendError({
      res,
      statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
      errors: [err as Error],
    });
  }
};

// ─────────────────────────────────────────────
// PUT /me/goals
// ─────────────────────────────────────────────

export const updateGoals = async (req: Request, res: Response) => {
  const userId  = req.user!.id;
  const payload: goalDto.UpdateUserGoalsRequest = req.body;

  try {
    const [goals, userProfile] = await Promise.all([
      db.userGoals.findUnique({ where: { user_id: userId } }),
      db.userProfile.findUnique({ where: { user_id: userId } }),
    ]);

    if (!goals) {
      return sendError({ res, statusCode: StatusCodes.NOT_FOUND, message: "User goals not found" });
    }
    if (!userProfile) {
      return sendError({ res, statusCode: StatusCodes.NOT_FOUND, message: "User profile not found" });
    }

    // Target weight validation
    const goalType     = payload.goal_type ?? goals.goal_type;
    const targetWeight = payload.target_weight ?? goals.target_weight;

    if (targetWeight != null) {
      if (goalType === "LOSE_WEIGHT" && targetWeight >= userProfile.weight) {
        return sendError({
          res,
          statusCode: StatusCodes.BAD_REQUEST,
          message: "Target weight must be less than current weight.",
        });
      }
      if (goalType === "GAIN_MUSCLE" && targetWeight <= userProfile.weight) {
        return sendError({
          res,
          statusCode: StatusCodes.BAD_REQUEST,
          message: "Target weight must be greater than current weight.",
        });
      }
    }

    const goal_or_diet_changed =
      payload.goal_type !== undefined || payload.dietary_type !== undefined;

    let macro_update: Record<string, any> = {};

    if (goal_or_diet_changed) {
      // Auto-recalculate macros, preserving learned TDEE
      const new_goal_type    = (payload.goal_type    ?? goals.goal_type)    as GoalType;
      const new_dietary_type = (payload.dietary_type ?? goals.dietary_type) as DietaryType;

      if (new_goal_type && new_dietary_type) {
        const recalc = await recalc_macros_for_user(userId, new_goal_type, new_dietary_type);
        if (recalc) macro_update = recalc;
      }
    } else if (
      payload.daily_protein_target !== undefined ||
      payload.daily_carb_target    !== undefined ||
      payload.daily_fat_target     !== undefined
    ) {
      // Manual macro override
      const new_macros = {
        daily_protein_target: payload.daily_protein_target ?? goals.daily_protein_target,
        daily_carb_target:    payload.daily_carb_target    ?? goals.daily_carb_target,
        daily_fat_target:     payload.daily_fat_target     ?? goals.daily_fat_target,
      };
      macro_update = {
        ...new_macros,
        daily_calorie_target: deriveGoalCalorieTarget(new_macros),
      };
    }

    const updatedGoals = await db.userGoals.update({
      where: { user_id: userId },
      data: {
        ...(payload.goal_type      !== undefined && { goal_type:      payload.goal_type as GoalType }),
        ...(payload.target_weight  !== undefined && { target_weight:  payload.target_weight }),
        ...(payload.dietary_type   !== undefined && { dietary_type:   payload.dietary_type as unknown as DietaryType }),
        ...macro_update,
      },
    });

    return sendSuccess<goalDto.UpdateUserGoalsResponse>({
      res,
      statusCode: StatusCodes.OK,
      data: { goals: updatedGoals as any },
      message: "Goals updated successfully",
    });
  } catch (err) {
    return sendError({
      res,
      statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
      errors: [err as Error],
    });
  }
};

// ─────────────────────────────────────────────
// POST /me/goals/recalculate
// ─────────────────────────────────────────────

export const recalculateGoals = async (req: Request, res: Response) => {
  const userId = req.user!.id;

  try {
    const [userProfile, goals] = await Promise.all([
      db.userProfile.findUnique({ where: { user_id: userId } }),
      db.userGoals.findUnique({ where: { user_id: userId } }),
    ]);

    if (!userProfile) {
      return sendError({ res, statusCode: StatusCodes.NOT_FOUND, message: "User profile not found" });
    }
    if (!goals) {
      return sendError({ res, statusCode: StatusCodes.NOT_FOUND, message: "User goals not found" });
    }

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

    const updatedGoals = await db.userGoals.update({
      where: { user_id: userId },
      data: {
        daily_protein_target: recalculatedMacros.protein_grams,
        daily_carb_target:    recalculatedMacros.carb_grams,
        daily_fat_target:     recalculatedMacros.fat_grams,
        daily_calorie_target: dailyCalorieTarget,
      },
    });

    return sendSuccess<goalDto.RecalculateGoalsResponse>({
      res,
      statusCode: StatusCodes.OK,
      data: { goals: updatedGoals as any },
      message: "Goals recalculated successfully",
    });
  } catch (err) {
    return sendError({
      res,
      statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
      errors: [err as Error],
    });
  }
};

// ─────────────────────────────────────────────
// GET /me/goals/status
// ─────────────────────────────────────────────

export const getGoalsStatus = async (req: Request, res: Response) => {
  const userId = req.user!.id;

  try {
    const goals = await db.userGoals.findUnique({ where: { user_id: userId } });
    if (!goals) {
      return sendError({ res, statusCode: StatusCodes.NOT_FOUND, message: "User goals not found" });
    }

    // Calculate current streak (food + weight logged each day)
    const recent_logs = await db.dailyLog.findMany({
      where: { user_id: userId },
      orderBy: { date: "desc" },
      take: 30,
      select: { date: true, total_calories: true, current_weight: true },
    });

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
      if (log.current_weight == null) break;
      streak++;
    }

    return sendSuccess<setupDto.GoalsStatusResponse>({
      res,
      statusCode: StatusCodes.OK,
      data: {
        tdee_estimate:              goals.tdee_estimate    ?? null,
        daily_calorie_target:       goals.daily_calorie_target ?? null,
        adaptation_confidence:      goals.adaptation_confidence,
        last_adapted_at:            goals.last_adapted_at  ?? null,
        adaptation_offset:          goals.adaptation_offset ?? null,
        plateau_detected:           goals.plateau_detected_at != null,
        streak_days:                streak,
        days_until_next_adaptation: days_until_next_adaptation(goals.last_adapted_at ?? null),
      },
    });
  } catch (err) {
    return sendError({
      res,
      statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
      errors: [err as Error],
    });
  }
};
