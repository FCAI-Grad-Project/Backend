import type { Request, Response } from "express";
import { sendError, sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { AppError, BadRequestError } from "../../errors/app.error";
import type { DetectionService } from "./detection.service";
import type { PaginationType } from "../../models/DTOs/shared.types";

export function makeDetectionController(service: DetectionService) {
  const submit = async (req: Request, res: Response) => {
    try {
      if (!req.file) throw new BadRequestError("Image file is required");
      const record = await service.submit(req.user!.id, req.file);
      return sendSuccess({
        res,
        statusCode: StatusCodes.ACCEPTED,
        message: "Detection submitted successfully",
        data: record,
      });
    } catch (err) {
      if (err instanceof AppError)
        return sendError({ res, statusCode: err.statusCode, message: err.message });
      return sendError({ res, statusCode: StatusCodes.INTERNAL_SERVER_ERROR, errors: [err as Error] });
    }
  };

  const get_result = async (req: Request, res: Response) => {
    try {
      const result = await service.get_result(req.user!.id, req.params.id as string);
      return sendSuccess({
        res,
        statusCode: StatusCodes.OK,
        data: result,
      });
    } catch (err) {
      if (err instanceof AppError)
        return sendError({ res, statusCode: err.statusCode, message: err.message });
      return sendError({ res, statusCode: StatusCodes.INTERNAL_SERVER_ERROR, errors: [err as Error] });
    }
  };

  const get_history = async (req: Request, res: Response) => {
    try {
      const { page, limit } = req.parsed.query as PaginationType;
      const data  = await service.get_history(req.user!.id, page, limit);
      return sendSuccess({ res, statusCode: StatusCodes.OK, data });
    } catch (err) {
      if (err instanceof AppError)
        return sendError({ res, statusCode: err.statusCode, message: err.message });
      return sendError({ res, statusCode: StatusCodes.INTERNAL_SERVER_ERROR, errors: [err as Error] });
    }
  };

  return { submit, get_result, get_history };
}
