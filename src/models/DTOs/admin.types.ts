import { z } from "zod";
import { AuditAction } from "@prisma/client";
import { Role, AccountStatus } from "../enums";
import { PaginationSchema } from "./shared.types";

const BROADCAST_TARGETS = ["ALL", "ACTIVE", "SUSPENDED", "SPECIFIC"] as const;

export const AdminUsersQuerySchema = PaginationSchema.extend({
  search: z.string().optional(),
  role: z.nativeEnum(Role).optional(),
  status: z.nativeEnum(AccountStatus).optional(),
});
export type AdminUsersQueryType = z.infer<typeof AdminUsersQuerySchema>;

// Query "true"/"false" string -> boolean | undefined.
const optionalQueryBool = z
  .enum(["true", "false"])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === "true"));

export const AdminMealsQuerySchema = PaginationSchema.extend({
  search: z.string().optional(),
  type: z.string().optional(),
  is_approved: optionalQueryBool,
  is_public: optionalQueryBool,
  is_public_requested: optionalQueryBool,
});
export type AdminMealsQueryType = z.infer<typeof AdminMealsQuerySchema>;

export const IngredientTypesQuerySchema = PaginationSchema.extend({
  search: z.string().optional(),
});
export type IngredientTypesQueryType = z.infer<
  typeof IngredientTypesQuerySchema
>;

export const AllergiesQuerySchema = PaginationSchema.extend({
  search: z.string().optional(),
});
export type AllergiesQueryType = z.infer<typeof AllergiesQuerySchema>;

export const ReportsQuerySchema = PaginationSchema.extend({
  meal_id: z.string().optional(),
});
export type ReportsQueryType = z.infer<typeof ReportsQuerySchema>;

export const AiInteractionsQuerySchema = PaginationSchema.extend({
  user_id: z.string().optional(),
});
export type AiInteractionsQueryType = z.infer<typeof AiInteractionsQuerySchema>;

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

// --- Admin user creation ----------------------------------------------------

export const CreateUserSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).trim(),
  role: z.nativeEnum(Role).default(Role.USER),
  password: z.string().min(8),
});
export type CreateUserType = z.infer<typeof CreateUserSchema>;

// --- Report resolve ---------------------------------------------------------

export const ResolveReportSchema = z.object({
  action: z.literal("resolve"),
});
export type ResolveReportType = z.infer<typeof ResolveReportSchema>;

// --- Meal reject ------------------------------------------------------------

export const RejectMealSchema = z.object({
  rejection_reason: z.string().trim().optional(),
});
export type RejectMealType = z.infer<typeof RejectMealSchema>;

// --- Audit log query --------------------------------------------------------

export const AuditLogQuerySchema = PaginationSchema.extend({
  action: z.nativeEnum(AuditAction).optional(),
  search: z.string().optional(),
});
export type AuditLogQueryType = z.infer<typeof AuditLogQuerySchema>;

// --- Analytics queries ------------------------------------------------------

export const AnalyticsDaysQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
});
export type AnalyticsDaysQueryType = z.infer<typeof AnalyticsDaysQuerySchema>;

export const AnalyticsLimitQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(10),
});
export type AnalyticsLimitQueryType = z.infer<typeof AnalyticsLimitQuerySchema>;
