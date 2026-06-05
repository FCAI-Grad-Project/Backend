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
  }).openapi("ApiSuccess"),
);

export const ApiErrorSchema = registry.register(
  "ApiError",
  z.object({
    success: z.literal(false),
    statusCode: z.number().int(),
    message: z.string().optional(),
    errors: z.array(ValidationErrorSchema).optional(),
  }).openapi("ApiError"),
);

export const successResponse = (description: string) => ({
  description,
  content: {
    "application/json": {
      schema: ApiSuccessSchema,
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
