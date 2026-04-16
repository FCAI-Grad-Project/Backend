import { Prisma } from "@prisma/client";
import { env } from "../config/env";
import { AppError } from "../errors/app.error";
import { handlePrismaError } from "../errors/prisma.error";
import logger from "../utils/logger";
import { sendError } from "../utils/send_response";
import type { Response, Request, NextFunction } from "express";
import { StatusCodes } from "http-status-codes";
import { MulterError } from "multer";

const errorHandler = (
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction,
) => {
  logger.error(err);
  if (err instanceof AppError) {
    if (!err.isOperational) {
      logger.error(`Non operational error`);
    }
    return sendError({
      res,
      statusCode: err.statusCode,
      message: err.message,
    });
  }

  // Multer errors (file upload)
  if (err instanceof MulterError) {
    logger.warn(`Multer error: ${err.code}`);

    const messages: Record<string, string> = {
      LIMIT_FILE_SIZE: "File size exceeds the allowed limit",
      LIMIT_FILE_COUNT: "Too many files uploaded",
      LIMIT_UNEXPECTED_FILE: "Unexpected file field",
      LIMIT_FIELD_KEY: "Field name too long",
      LIMIT_FIELD_VALUE: "Field value too long",
      LIMIT_FIELD_COUNT: "Too many fields",
      LIMIT_PART_COUNT: "Too many parts",
    };

    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: messages[err.code] || "File upload error",
      errors:
        env.server.env_type === "development" ? [err as Error] : undefined,
    });
  }

  // Prisma known errors (P2xxx codes)
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    logger.warn(`Prisma known error`);

    const appError = handlePrismaError(err);
    return sendError({
      res,
      statusCode: appError.statusCode,
      message: appError.message,
      errors:
        env.server.env_type === "development" ? [err as Error] : undefined,
    });
  }
  // Prisma validation errors
  if (err instanceof Prisma.PrismaClientValidationError) {
    logger.warn(`Prisma validation error`);

    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: `Invalid data provided to the database`,
      errors:
        env.server.env_type === "development" ? [err as Error] : undefined,
    });
  }

  logger.error(`Unhandled error`);
  return sendError({
    res,
    statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
    message:
      env.server.env_type === "production"
        ? "Internal server error"
        : err.message,
  });
};

export default errorHandler;
