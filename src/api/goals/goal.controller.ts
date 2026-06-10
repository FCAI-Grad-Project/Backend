import type { Request, Response } from "express";
import { sendError, sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { AppError } from "../../errors/app.error";
import type { GoalService } from "./goal.service";
import type * as goalDto from "../../models/DTOs/goals.types";
import type * as setupDto from "../../models/DTOs/setup.types";

export function makeGoalController(goal_service: GoalService) {
  const setupProfile = async (req: Request, res: Response) => {
    try {
      const data = await goal_service.setupProfile(req.user!.id, req.body);
      return sendSuccess<setupDto.SetupProfileResponse>({
        res,
        statusCode: StatusCodes.CREATED,
        message: "Profile set up successfully.",
        data,
      });
    } catch (err) {
      if (err instanceof AppError)
        return sendError({ res, statusCode: err.statusCode, message: err.message });
      return sendError({ res, statusCode: StatusCodes.INTERNAL_SERVER_ERROR, errors: [err as Error] });
    }
  };

  const getGoals = async (req: Request, res: Response) => {
    try {
      const goals = await goal_service.getGoals(req.user!.id);
      return sendSuccess<goalDto.GetUserGoalsResponse>({ res, statusCode: StatusCodes.OK, data: goals as any });
    } catch (err) {
      if (err instanceof AppError)
        return sendError({ res, statusCode: err.statusCode, message: err.message });
      return sendError({ res, statusCode: StatusCodes.INTERNAL_SERVER_ERROR, errors: [err as Error] });
    }
  };

  const updateGoals = async (req: Request, res: Response) => {
    try {
      const updatedGoals = await goal_service.updateGoals(req.user!.id, req.body);
      return sendSuccess<goalDto.UpdateUserGoalsResponse>({
        res,
        statusCode: StatusCodes.OK,
        data: { goals: updatedGoals as any },
        message: "Goals updated successfully",
      });
    } catch (err) {
      if (err instanceof AppError)
        return sendError({ res, statusCode: err.statusCode, message: err.message });
      return sendError({ res, statusCode: StatusCodes.INTERNAL_SERVER_ERROR, errors: [err as Error] });
    }
  };

  const recalculateGoals = async (req: Request, res: Response) => {
    try {
      const updatedGoals = await goal_service.recalculateGoals(req.user!.id);
      return sendSuccess<goalDto.RecalculateGoalsResponse>({
        res,
        statusCode: StatusCodes.OK,
        data: { goals: updatedGoals as any },
        message: "Goals recalculated successfully",
      });
    } catch (err) {
      if (err instanceof AppError)
        return sendError({ res, statusCode: err.statusCode, message: err.message });
      return sendError({ res, statusCode: StatusCodes.INTERNAL_SERVER_ERROR, errors: [err as Error] });
    }
  };

  const getGoalsStatus = async (req: Request, res: Response) => {
    try {
      const data = await goal_service.getGoalsStatus(req.user!.id);
      return sendSuccess<setupDto.GoalsStatusResponse>({ res, statusCode: StatusCodes.OK, data });
    } catch (err) {
      if (err instanceof AppError)
        return sendError({ res, statusCode: err.statusCode, message: err.message });
      return sendError({ res, statusCode: StatusCodes.INTERNAL_SERVER_ERROR, errors: [err as Error] });
    }
  };

  return { setupProfile, getGoals, updateGoals, recalculateGoals, getGoalsStatus };
}
