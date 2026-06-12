import { z } from "zod";
import { Role, AccountStatus } from "../enums";
import { PaginationSchema } from "./shared.types";

const BROADCAST_TARGETS = ["ALL", "ACTIVE", "SUSPENDED", "SPECIFIC"] as const;

export const AdminUsersQuerySchema = PaginationSchema.extend({
  search: z.string().optional(),
  role: z.nativeEnum(Role).optional(),
  status: z.nativeEnum(AccountStatus).optional(),
});
export type AdminUsersQueryType = z.infer<typeof AdminUsersQuerySchema>;

export const UpdateUserStatusSchema = z.object({
  status: z.nativeEnum(AccountStatus),
});
export type UpdateUserStatusType = z.infer<typeof UpdateUserStatusSchema>;

export const UpdateUserRoleSchema = z.object({
  role: z.nativeEnum(Role),
});
export type UpdateUserRoleType = z.infer<typeof UpdateUserRoleSchema>;

export const ApproveMealSchema = z.object({
  is_public: z.boolean(),
  is_approved: z.boolean().default(false),
  rejection_reason: z.string().optional(),
});
export type ApproveMealType = z.infer<typeof ApproveMealSchema>;

export const CreateIngredientTypeSchema = z.object({
  name: z.string().min(1).trim(),
  description: z.string().optional(),
});
export type CreateIngredientTypeType = z.infer<typeof CreateIngredientTypeSchema>;

export const UpdateIngredientTypeSchema = z
  .object({
    name: z.string().min(1).trim().optional(),
    description: z.string().optional(),
  })
  .refine((data) => data.name !== undefined || data.description !== undefined, {
    message: "At least one of name or description is required",
  });
export type UpdateIngredientTypeType = z.infer<typeof UpdateIngredientTypeSchema>;

export const CreateAllergySchema = z.object({
  name: z.string().min(1).trim(),
  description: z.string().optional(),
});
export type CreateAllergyType = z.infer<typeof CreateAllergySchema>;

export const UpdateAllergySchema = z.object({
  name: z.string().min(1).trim().optional(),
  description: z.string().optional(),
});
export type UpdateAllergyType = z.infer<typeof UpdateAllergySchema>;

export const CreateUnitConversionSchema = z.object({
  from_unit: z.string().min(1),
  to_unit: z.string().min(1),
  conversion_factor: z.number().positive(),
});
export type CreateUnitConversionType = z.infer<typeof CreateUnitConversionSchema>;

export const UpdateUnitConversionSchema = z.object({
  conversion_factor: z.number().positive(),
});
export type UpdateUnitConversionType = z.infer<typeof UpdateUnitConversionSchema>;

export const UserGrowthQuerySchema = z.object({
  granularity: z.enum(["daily", "weekly", "monthly"]).default("daily"),
  days: z.coerce.number().int().min(1).max(365).default(30),
});
export type UserGrowthQueryType = z.infer<typeof UserGrowthQuerySchema>;

export const SendEmailSchema = z.object({
  user_id: z.string().min(1),
  subject: z.string().min(1).trim(),
  body: z.string().min(1),
});
export type SendEmailType = z.infer<typeof SendEmailSchema>;

export const SendNotificationSchema = z.object({
  user_id: z.string().min(1),
  title: z.string().min(1).trim(),
  body: z.string().min(1),
  data: z.record(z.string(), z.string()).optional(),
});
export type SendNotificationType = z.infer<typeof SendNotificationSchema>;

export const BroadcastNotificationSchema = z
  .object({
    title: z.string().min(1).trim(),
    body: z.string().min(1),
    target: z.enum(BROADCAST_TARGETS),
    user_ids: z.array(z.string()).optional(),
  })
  .refine(
    (data) =>
      data.target !== "SPECIFIC" ||
      (Array.isArray(data.user_ids) && data.user_ids.length > 0),
    { message: "user_ids array required for SPECIFIC target", path: ["user_ids"] },
  );
export type BroadcastNotificationType = z.infer<typeof BroadcastNotificationSchema>;

export const BroadcastEmailSchema = z
  .object({
    subject: z.string().min(1).trim(),
    body: z.string().min(1),
    target: z.enum(BROADCAST_TARGETS),
    user_ids: z.array(z.string()).optional(),
  })
  .refine(
    (data) =>
      data.target !== "SPECIFIC" ||
      (Array.isArray(data.user_ids) && data.user_ids.length > 0),
    { message: "user_ids array required for SPECIFIC target", path: ["user_ids"] },
  );
export type BroadcastEmailType = z.infer<typeof BroadcastEmailSchema>;
