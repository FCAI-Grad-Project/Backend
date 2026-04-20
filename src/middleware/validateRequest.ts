import type { Request, Response, NextFunction } from "express";
import { StatusCodes } from "http-status-codes";
import { type ZodSchema, ZodError } from "zod";
import { sendError } from "../utils/send_response";

export function validateRequest<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const errors = formatZodError(result.error);
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Request validation failed",
        errors: errors,
      });
    }

    req.body = result.data;
    next();
  };
}

function formatZodError(error: ZodError) {
  return error.errors.map((e) => ({
    field: e.path.join("."),
    message: e.message,
  }));
}

