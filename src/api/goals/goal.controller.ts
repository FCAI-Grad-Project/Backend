import * as goalDto from "../../models/DTOs/goals.types"
import type { AuthRequest } from "../../middleware/auth.middleware";
import type { Response } from "express";
import { db } from "../../lib/db";
import { sendError, sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { calcDefaultMacroTargets, deriveGoalCalorieTarget, deriveAge } from "../../utils/equations";




export const getGoals = async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id

    try {
        const goals = await db.userGoals.findUnique({
            where: { user_id: userId }
        });

        if (!goals) {
            return sendError({
                res,
                statusCode: StatusCodes.NOT_FOUND,
                message: "User goals not found"
            });
        }

        
        return sendSuccess<goalDto.GetUserGoalsResponse>({
            res,
            statusCode: StatusCodes.OK,
            data: goals
        });
    } catch (err) {
        return sendError({
            res,
            statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
            errors: [err as Error]
        })
    }
}

export const updateGoals = async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const payload: goalDto.UpdateUserGoalsRequest = req.body;

    try {
        const goals = await db.userGoals.findUnique({
            where: { user_id: userId }
        });

        if (!goals) {
            return sendError({
                res,
                statusCode: StatusCodes.NOT_FOUND,
                message: "User goals not found"
            });
        }

        const userProfile = await db.userProfile.findUnique({
            where: { user_id: userId }
        });

        if (!userProfile) {
            return sendError({
                res,
                statusCode: StatusCodes.NOT_FOUND,
                message: "User profile not found"
            });
        }

        const goalType = payload.goal_type ?? goals.goal_type;
        const targetWeight = payload.target_weight ?? goals.target_weight;
        const currentWeight = userProfile.weight;

        if (targetWeight !== null && targetWeight !== undefined) {
            if (goalType === "LOSE_WEIGHT" && targetWeight >= currentWeight) {
                return sendError({
                    res,
                    statusCode: StatusCodes.BAD_REQUEST,
                    message: `Target weight must be less than current weight.`
                });
            }

            if (goalType === "GAIN_MUSCLE" && targetWeight <= currentWeight) {
                return sendError({
                    res,
                    statusCode: StatusCodes.BAD_REQUEST,
                    message: `Target weight must be greater than current weight.`
                });
            }
        }

        const updateData: any = {};

        if (payload.daily_protein_target !== undefined) updateData.daily_protein_target = payload.daily_protein_target;
        if (payload.daily_carb_target !== undefined) updateData.daily_carb_target = payload.daily_carb_target;
        if (payload.daily_fat_target !== undefined) updateData.daily_fat_target = payload.daily_fat_target;
        if (payload.goal_type !== undefined) updateData.goal_type = payload.goal_type;
        if (payload.target_weight !== undefined) updateData.target_weight = payload.target_weight;
        if (payload.dietary_type !== undefined) updateData.dietary_type = payload.dietary_type;

        if (
            payload.daily_protein_target !== undefined ||
            payload.daily_carb_target !== undefined ||
            payload.daily_fat_target !== undefined
        ) {
            const new_macros = {
                daily_protein_target: payload.daily_protein_target ?? goals.daily_protein_target,
                daily_carb_target: payload.daily_carb_target ?? goals.daily_carb_target,
                daily_fat_target: payload.daily_fat_target ?? goals.daily_fat_target
            };
            updateData.daily_calorie_target = deriveGoalCalorieTarget(new_macros);
        }

        const updatedGoals = await db.userGoals.update({
            where: { user_id: userId },
            data: updateData
        });

        return sendSuccess<goalDto.UpdateUserGoalsResponse>({
            res,
            statusCode: StatusCodes.OK,
            data: { goals: updatedGoals },
            message: "Goals updated successfully"
        });
    } catch (err) {
        return sendError({
            res,
            statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
            errors: [err as Error]
        });
    }
}

export const recalculateGoals = async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;

    try {
        const userProfile = await db.userProfile.findUnique({
            where: { user_id: userId }
        });

        if (!userProfile) {
            return sendError({
                res,
                statusCode: StatusCodes.NOT_FOUND,
                message: "User profile not found"
            });
        }

        const goals = await db.userGoals.findUnique({
            where: { user_id: userId }
        });

        if (!goals) {
            return sendError({
                res,
                statusCode: StatusCodes.NOT_FOUND,
                message: "User goals not found"
            });
        }

        const age = deriveAge(userProfile.date_of_birth);

        const recalculatedMacros = calcDefaultMacroTargets(
            userProfile.weight,
            userProfile.height,
            age,
            userProfile.gender,
            userProfile.activity_level,
            goals.goal_type || "MAINTAIN",
            userProfile.progress_pace,
            goals.dietary_type || "OMNIVORE"
        );

        const dailyCalorieTarget = deriveGoalCalorieTarget({
            daily_protein_target: recalculatedMacros.protein_grams,
            daily_carb_target: recalculatedMacros.carb_grams,
            daily_fat_target: recalculatedMacros.fat_grams
        });

        const updatedGoals = await db.userGoals.update({
            where: { user_id: userId },
            data: {
                daily_protein_target: recalculatedMacros.protein_grams,
                daily_carb_target: recalculatedMacros.carb_grams,
                daily_fat_target: recalculatedMacros.fat_grams,
                daily_calorie_target: dailyCalorieTarget
            }
        });

        return sendSuccess<goalDto.RecalculateGoalsResponse>({
            res,
            statusCode: StatusCodes.OK,
            data: { goals: updatedGoals },
            message: "Goals recalculated successfully"
        });
    } catch (err) {
        return sendError({
            res,
            statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
            errors: [err as Error]
        });
    }
}



