import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { StatusCodes } from "http-status-codes";

export interface ValidatedRequest<T = any> extends Request {
  validatedData?: T;
}

export const validateRequest = (schema: z.ZodSchema) => {
  return async (req: ValidatedRequest, res: Response, next: NextFunction) => {
    try {
      const validatedData = await schema.parseAsync(req.body);
      req.validatedData = validatedData;
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(StatusCodes.BAD_REQUEST).json({
          message: "Validation failed",
          errors: error.errors.map((err : any) => ({
            field: err.path.join("."),
            message: err.message,
          })),
        });
      }
      next(error);
    }
  };
};