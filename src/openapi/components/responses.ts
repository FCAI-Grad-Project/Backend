import { z } from "zod";
import { registry } from "../setup";

const ValidationErrorSchema = z.object({
  field: z.string(),
  message: z.string(),
});

export const ApiSuccessSchema = registry.register(
  "ApiSuccess",
  z.object({
    success: z.literal(true),
    statusCode: z.number().int(),
    message: z.string().optional(),
    data: z.unknown().optional(),
    timestamp: z.string().openapi({ example: "2025-06-15T10:00:00.000Z" }),
  }).openapi("ApiSuccess"),
);

export const ApiErrorSchema = registry.register(
  "ApiError",
  z.object({
    success: z.literal(false),
    statusCode: z.number().int(),
    message: z.string().optional(),
    errors: z.array(ValidationErrorSchema).optional(),
    timestamp: z.string().openapi({ example: "2025-06-15T10:00:00.000Z" }),
  }).openapi("ApiError"),
);

/**
 * Build a 2xx response. Pass `data` to render a concrete example payload in the
 * docs instead of the generic `{ success, statusCode, message, data }` skeleton.
 * `statusCode` defaults to 200; override for 201 etc.
 */
export const successResponse = (
  description: string,
  data?: unknown,
  statusCode = 200,
) => ({
  description,
  content: {
    "application/json": {
      schema: ApiSuccessSchema,
      ...(data !== undefined && {
        example: {
          success: true,
          statusCode,
          message: description,
          data,
          timestamp: "2025-06-15T10:00:00.000Z",
        },
      }),
    },
  },
});

export const errorResponse = (description: string) => ({
  description,
  content: {
    "application/json": {
      schema: ApiErrorSchema,
    },
  },
});
