import { Prisma } from "@prisma/client";
import { AppError } from "./app.error.ts";

export function handlePrismaError(
  error: Prisma.PrismaClientKnownRequestError,
): AppError {
  switch (error.code) {
    case "P2002":
      return new AppError(
        `Duplicate value on field: ${error.meta?.target}`,
        409,
      );
    case "P2025":
      return new AppError("Record not found", 404);
    case "P2003":
      return new AppError(
        `Foreign key constraint failed on field: ${error.meta?.field_name}`,
        400,
      );
    case "P2014":
      return new AppError("Invalid relation", 400);
    default:
      return new AppError(`Database error: ${error.message}`, 500);
  }
}
