import express, { type Request, type Router } from "express";
import { onlyAdmin } from "../../middleware/authorization.middleware";
import { auth_middleware } from "../../middleware/auth.middleware";
import { sendSuccess } from "../../utils/send_response";
import { validateRequest } from "../../middleware/validateRequest";
import {
  PaginationSchema,
  type PaginationType,
} from "../../models/DTOs/shared.types";
import {
  AdminUsersQuerySchema,
  ApproveMealSchema,
  AnalyticsDaysQuerySchema,
  AnalyticsLimitQuerySchema,
  AuditLogQuerySchema,
  BroadcastEmailSchema,
  BroadcastNotificationSchema,
  CreateAllergySchema,
  CreateIngredientTypeSchema,
  CreateUserSchema,
  RejectMealSchema,
  ResolveReportSchema,
  SendEmailSchema,
  SendNotificationSchema,
  UpdateAllergySchema,
  UpdateIngredientTypeSchema,
  UpdateUserRoleSchema,
  UpdateUserStatusSchema,
  UserGrowthQuerySchema,
  type AdminUsersQueryType,
  type ApproveMealType,
  type AnalyticsDaysQueryType,
  type AnalyticsLimitQueryType,
  type AuditLogQueryType,
  type BroadcastEmailType,
  type BroadcastNotificationType,
  type CreateAllergyType,
  type CreateIngredientTypeType,
  type CreateUserType,
  type RejectMealType,
  type SendEmailType,
  type SendNotificationType,
  type UpdateAllergyType,
  type UpdateIngredientTypeType,
  type UpdateUserRoleType,
  type UpdateUserStatusType,
  type UserGrowthQueryType,
} from "../../models/DTOs/admin.types";
import { StatusCodes } from "http-status-codes";
import { AdminService } from "./admin.service";
import { PrismaAdminRepository } from "../../repositories/prisma/PrismaAdminRepository";
import { ReminderNotificationService } from "../../lib/notification.adapter";
import { PrismaUserRepository } from "../../repositories/prisma/PrismaUserRepository";
import { S3StorageService } from "../../lib/s3.adapter";
import { sendEmail } from "../../queues/email.publisher";
import { db } from "../../lib/db";
import { increment_token_version } from "../../lib/redis";

export const admin_router: Router = express.Router();

const admin_service = new AdminService(
  new PrismaAdminRepository(db),
  sendEmail,
  new ReminderNotificationService(new PrismaUserRepository(db)),
  increment_token_version,
  new S3StorageService(),
);

/** Extracts the acting admin + request IP for audit logging. */
const actorOf = (req: Request) => ({ admin_id: req.user!.id, ip: req.ip });

admin_router.use(auth_middleware);
admin_router.use(onlyAdmin);

// --- Stats -----------------------------------------------------------------

admin_router.get("/stats", async (_req, res) => {
  const stats = await admin_service.get_stats();
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: stats });
});

// --- Users -----------------------------------------------------------------

admin_router.get(
  "/users",
  validateRequest(AdminUsersQuerySchema, "query"),
  async (req, res) => {
    const { page, limit, search, role, status } = req.parsed
      .query as AdminUsersQueryType;

    const result = await admin_service.get_users(
      page,
      limit,
      search,
      role,
      status,
    );

    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

admin_router.post(
  "/users",
  validateRequest(CreateUserSchema),
  async (req: Request, res) => {
    const input = req.body as CreateUserType;

    const user = await admin_service.create_user(input, actorOf(req));

    return sendSuccess({
      res,
      statusCode: StatusCodes.CREATED,
      data: user,
      message: "User created",
    });
  },
);

admin_router.get("/users/:user_id", async (req, res) => {
  const user_id = req.params.user_id;
  const user = await admin_service.get_user_by_id(user_id);
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: user });
});

admin_router.patch(
  "/users/:user_id/status",
  validateRequest(UpdateUserStatusSchema),
  async (req: Request, res) => {
    const user_id = req.params.user_id as string;
    const { status } = req.body as UpdateUserStatusType;

    const user = await admin_service.update_user_status(
      user_id,
      status,
      actorOf(req),
    );

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: user,
      message: `User status updated to ${status}`,
    });
  },
);

admin_router.patch(
  "/users/:user_id/role",
  validateRequest(UpdateUserRoleSchema),
  async (req: Request, res) => {
    const user_id = req.params.user_id as string;
    const { role } = req.body as UpdateUserRoleType;

    const user = await admin_service.update_user_role(
      user_id,
      role,
      actorOf(req),
    );

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: user,
      message: `User role updated to ${role}`,
    });
  },
);

admin_router.delete("/users/:user_id", async (req: Request, res) => {
  const user_id = req.params.user_id as string;

  await admin_service.delete_user(user_id, actorOf(req));

  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    message: "User deleted successfully",
  });
});

admin_router.get("/users/:user_id/sessions", async (req, res) => {
  const user_id = req.params.user_id;
  const sessions = await admin_service.get_user_sessions(user_id);
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: sessions });
});

admin_router.delete("/users/:user_id/sessions", async (req, res) => {
  const user_id = req.params.user_id;
  const result = await admin_service.revoke_user_sessions(user_id);
  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    data: result,
    message: `Revoked ${result.revoked} session(s)`,
  });
});

// --- Meals -----------------------------------------------------------------

admin_router.get(
  "/meals",
  validateRequest(PaginationSchema, "query"),
  async (req, res) => {
    const { page, limit } = req.parsed.query as PaginationType;
    const { search, type, is_approved, is_public, is_public_requested } =
      req.query as Record<string, string>;

    const result = await admin_service.get_all_meals(
      page,
      limit,
      search,
      type,
      is_approved !== undefined ? is_approved === "true" : undefined,
      is_public !== undefined ? is_public === "true" : undefined,
      is_public_requested !== undefined
        ? is_public_requested === "true"
        : undefined,
    );

    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

admin_router.get(
  "/meals/pending",
  validateRequest(PaginationSchema, "query"),
  async (req, res) => {
    const { page, limit } = req.parsed.query as PaginationType;

    const result = await admin_service.get_pending_meals(page, limit);

    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

admin_router.get("/meals/:meal_id", async (req, res) => {
  const meal = await admin_service.get_meal_by_id(req.params.meal_id);
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: meal });
});

admin_router.patch(
  "/meals/:meal_id/approve",
  validateRequest(ApproveMealSchema),
  async (req: Request, res) => {
    const meal_id = req.params.meal_id as string;
    const { is_public, is_approved, rejection_reason } =
      req.body as ApproveMealType;

    const meal = await admin_service.approve_meal(
      meal_id,
      is_public,
      is_approved,
      actorOf(req),
      rejection_reason,
    );

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: meal,
      message: `Meal ${is_public ? (is_approved ? "approved and made public" : "made public") : "rejected"}`,
    });
  },
);

admin_router.patch(
  "/meals/:meal_id/reject",
  validateRequest(RejectMealSchema),
  async (req: Request, res) => {
    const meal_id = req.params.meal_id as string;
    const { rejection_reason } = req.body as RejectMealType;

    const meal = await admin_service.reject_meal(
      meal_id,
      actorOf(req),
      rejection_reason,
    );

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: meal,
      message: "Meal rejected",
    });
  },
);

admin_router.delete("/meals/:meal_id", async (req: Request, res) => {
  const meal_id = req.params.meal_id as string;

  await admin_service.delete_meal(meal_id, actorOf(req));

  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    message: "Meal deleted",
  });
});

// --- Ingredient Types ------------------------------------------------------

admin_router.get(
  "/ingredient-types",
  validateRequest(PaginationSchema, "query"),
  async (req, res) => {
    const { page, limit } = req.parsed.query as PaginationType;
    const { search } = req.query as Record<string, string>;

    const result = await admin_service.get_ingredient_types(
      page,
      limit,
      search,
    );
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

admin_router.post(
  "/ingredient-types",
  validateRequest(CreateIngredientTypeSchema),
  async (req, res) => {
    const { name, description } = req.body as CreateIngredientTypeType;

    const type = await admin_service.create_ingredient_type(name, description);
    return sendSuccess({ res, statusCode: StatusCodes.CREATED, data: type });
  },
);

admin_router.patch(
  "/ingredient-types/:id",
  validateRequest(UpdateIngredientTypeSchema),
  async (req, res) => {
    const id = req.params.id as string;
    const { name, description } = req.body as UpdateIngredientTypeType;

    const type = await admin_service.update_ingredient_type(
      id,
      name,
      description,
    );
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: type });
  },
);

admin_router.delete("/ingredient-types/:id", async (req, res) => {
  const { id } = req.params;
  await admin_service.delete_ingredient_type(id);
  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    message: "Ingredient type deleted",
  });
});

// --- Allergies Catalog -----------------------------------------------------

admin_router.get(
  "/allergies",
  validateRequest(PaginationSchema, "query"),
  async (req, res) => {
    const { page, limit } = req.parsed.query as PaginationType;
    const { search } = req.query as Record<string, string>;

    const result = await admin_service.get_allergies(page, limit, search);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

admin_router.post(
  "/allergies",
  validateRequest(CreateAllergySchema),
  async (req, res) => {
    const { name, description } = req.body as CreateAllergyType;

    const allergy = await admin_service.create_allergy(name, description);
    return sendSuccess({ res, statusCode: StatusCodes.CREATED, data: allergy });
  },
);

admin_router.patch(
  "/allergies/:id",
  validateRequest(UpdateAllergySchema),
  async (req, res) => {
    const id = req.params.id as string;
    const { name, description } = req.body as UpdateAllergyType;

    const allergy = await admin_service.update_allergy(id, name, description);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: allergy });
  },
);

admin_router.delete("/allergies/:id", async (req, res) => {
  const { id } = req.params;
  await admin_service.delete_allergy(id);
  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    message: "Allergy deleted",
  });
});

// --- Reports ---------------------------------------------------------------

admin_router.get(
  "/reports",
  validateRequest(PaginationSchema, "query"),
  async (req, res) => {
    const { page, limit } = req.parsed.query as PaginationType;
    const { meal_id } = req.query as Record<string, string>;

    const result = await admin_service.get_meal_reports(page, limit, meal_id);

    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

admin_router.delete("/reports/:user_id/:meal_id", async (req: Request, res) => {
  const user_id = req.params.user_id as string;
  const meal_id = req.params.meal_id as string;
  await admin_service.dismiss_report(user_id, meal_id, actorOf(req));
  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    message: "Report dismissed",
  });
});

admin_router.patch(
  "/reports/:user_id/:meal_id",
  validateRequest(ResolveReportSchema),
  async (req: Request, res) => {
    const user_id = req.params.user_id as string;
    const meal_id = req.params.meal_id as string;
    await admin_service.resolve_report(user_id, meal_id, actorOf(req));
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Report resolved",
    });
  },
);

// --- AI Interactions -------------------------------------------------------

admin_router.get(
  "/ai-interactions",
  validateRequest(PaginationSchema, "query"),
  async (req, res) => {
    const { page, limit } = req.parsed.query as PaginationType;
    const { user_id } = req.query as Record<string, string>;

    const result = await admin_service.get_ai_interactions(
      page,
      limit,
      user_id,
    );
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

// --- Analytics -------------------------------------------------------------

admin_router.get(
  "/analytics/user-growth",
  validateRequest(UserGrowthQuerySchema, "query"),
  async (req, res) => {
    const { granularity, days } = req.parsed.query as UserGrowthQueryType;

    const result = await admin_service.get_user_growth(granularity, days);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

admin_router.get("/analytics/meal-distribution", async (_req, res) => {
  const result = await admin_service.get_meal_distribution();
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
});

admin_router.get(
  "/analytics/daily-active",
  validateRequest(AnalyticsDaysQuerySchema, "query"),
  async (req, res) => {
    const { days } = req.parsed.query as AnalyticsDaysQueryType;
    const result = await admin_service.get_daily_active(days);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

admin_router.get(
  "/analytics/public-meals",
  validateRequest(AnalyticsDaysQuerySchema, "query"),
  async (req, res) => {
    const { days } = req.parsed.query as AnalyticsDaysQueryType;
    const result = await admin_service.get_public_meals(days);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

admin_router.get(
  "/analytics/top-reported-meals",
  validateRequest(AnalyticsLimitQuerySchema, "query"),
  async (req, res) => {
    const { limit } = req.parsed.query as AnalyticsLimitQueryType;
    const result = await admin_service.get_top_reported_meals(limit);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

admin_router.get(
  "/analytics/recent-activity",
  validateRequest(AnalyticsLimitQuerySchema, "query"),
  async (req, res) => {
    const { limit } = req.parsed.query as AnalyticsLimitQueryType;
    const result = await admin_service.get_recent_activity(limit);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

// --- Audit Log -------------------------------------------------------------

admin_router.get(
  "/audit-logs",
  validateRequest(AuditLogQuerySchema, "query"),
  async (req, res) => {
    const { page, limit, action, search } = req.parsed
      .query as AuditLogQueryType;
    const result = await admin_service.get_audit_logs(
      page,
      limit,
      action,
      search,
    );
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

// --- Email History ---------------------------------------------------------

admin_router.get(
  "/emails",
  validateRequest(PaginationSchema, "query"),
  async (req, res) => {
    const { page, limit } = req.parsed.query as PaginationType;
    const result = await admin_service.get_email_history(page, limit);
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

// --- Per-User Sub-Resources ------------------------------------------------

admin_router.get("/users/:user_id/stats", async (req, res) => {
  const { user_id } = req.params;
  const result = await admin_service.get_user_stats(user_id);
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
});

admin_router.get(
  "/users/:user_id/reports",
  validateRequest(PaginationSchema, "query"),
  async (req: Request, res) => {
    const user_id = req.params.user_id as string;
    const { page, limit } = req.parsed.query as PaginationType;

    const result = await admin_service.get_user_meal_reports(
      user_id,
      page,
      limit,
    );
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

admin_router.get(
  "/users/:user_id/ai-reports",
  validateRequest(PaginationSchema, "query"),
  async (req: Request, res) => {
    const user_id = req.params.user_id as string;
    const { page, limit } = req.parsed.query as PaginationType;

    const result = await admin_service.get_user_ai_reports(
      user_id,
      page,
      limit,
    );
    return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
  },
);

// --- Quick Actions ----------------------------------------------------------

admin_router.post(
  "/actions/send-email",
  validateRequest(SendEmailSchema),
  async (req: Request, res) => {
    const { user_id, subject, body } = req.body as SendEmailType;

    const result = await admin_service.send_admin_email(
      user_id,
      subject,
      body,
      actorOf(req),
    );
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: result,
      message: "Email queued",
    });
  },
);

admin_router.post(
  "/actions/send-notification",
  validateRequest(SendNotificationSchema),
  async (req: Request, res) => {
    const { user_id, title, body, data } = req.body as SendNotificationType;

    const result = await admin_service.send_admin_notification(
      user_id,
      title,
      body,
      actorOf(req),
      data,
    );
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: result,
      message: "Notification queued",
    });
  },
);

admin_router.post(
  "/actions/broadcast-notification",
  validateRequest(BroadcastNotificationSchema),
  async (req: Request, res) => {
    const { title, body, target, user_ids } =
      req.body as BroadcastNotificationType;

    const result = await admin_service.broadcast_notification(
      title,
      body,
      target,
      actorOf(req),
      user_ids,
    );
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: result,
      message: `Notification sent to ${result.sent} user(s)`,
    });
  },
);

admin_router.post(
  "/actions/broadcast-email",
  validateRequest(BroadcastEmailSchema),
  async (req: Request, res) => {
    const { subject, body, target, user_ids } = req.body as BroadcastEmailType;

    const result = await admin_service.broadcast_email(
      subject,
      body,
      target,
      actorOf(req),
      user_ids,
    );
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: result,
      message: `Email sent to ${result.sent} user(s)`,
    });
  },
);
