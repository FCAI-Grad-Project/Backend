import type { Request, Response, NextFunction } from "express";
import { StatusCodes } from "http-status-codes";
import { type ZodSchema, ZodError } from "zod";
import { sendError } from "../utils/send_response";

type ValidationTarget = "body" | "query" | "params";

export function validateRequest<T>(
  schema: ZodSchema<T>,
  target: ValidationTarget = "body",
) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[target]);

    if (!result.success) {
      const errors = formatZodError(result.error);
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Request validation failed",
        errors: errors,
      });
    }
    if (target === "body") {
      req.body = result.data;
    } else {
      req.parsed ??= {};
      req.parsed[target] = result.data;
    }
    next();
  };
}

function formatZodError(error: ZodError) {
  return error.issues.map((e) => ({
    field: e.path.join("."),
    message: e.message,
  }));
}
