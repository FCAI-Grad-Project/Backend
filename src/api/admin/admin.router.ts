import express, { type Request, type Router } from "express";
import { onlyAdmin } from "../../middleware/authorization.middleware";
import { auth_middleware } from "../../middleware/auth.middleware";
import { sendError, sendSuccess } from "../../utils/send_response";
import { validateRequest } from "../../middleware/validateRequest";
import {
  PaginationSchema,
  type PaginationType,
} from "../../models/DTOs/shared.types";
import { StatusCodes } from "http-status-codes";
import { AccountStatus, Role } from "../../models/enums";
import { AdminService } from "./admin.service";
import { PrismaAdminRepository } from "../../repositories/prisma/PrismaAdminRepository";
import { ReminderNotificationService } from "../../lib/notification.adapter";
import { PrismaUserRepository } from "../../repositories/prisma/PrismaUserRepository";
import { sendEmail } from "../../queues/email.publisher";
import { db } from "../../lib/db";
import { increment_token_version } from "../../lib/redis";

export const admin_router: Router = express.Router();

const admin_service = new AdminService(
  new PrismaAdminRepository(db),
  sendEmail,
  new ReminderNotificationService(new PrismaUserRepository(db)),
  increment_token_version,
);

admin_router.use(auth_middleware);
admin_router.use(onlyAdmin);

// --- Stats -----------------------------------------------------------------

admin_router.get("/stats", async (_req, res) => {
  const stats = await admin_service.get_stats();
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: stats });
});

// --- Users -----------------------------------------------------------------

admin_router.get("/users", validateRequest(PaginationSchema, "query"), async (req, res) => {
  const { page, limit } = req.parsed.query as PaginationType;
  const { search, role, status } = req.query as Record<string, string>;

  if (role && !Object.values(Role).includes(role as Role)) {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: `Invalid role. Must be one of: ${Object.values(Role).join(", ")}`,
    });
  }

  if (
    status &&
    !Object.values(AccountStatus).includes(status as AccountStatus)
  ) {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: `Invalid status. Must be one of: ${Object.values(AccountStatus).join(", ")}`,
    });
  }

  const result = await admin_service.get_users(page, limit, search, role, status);

  return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
});

admin_router.get("/users/:user_id", async (req, res) => {
  const user_id = req.params.user_id;
  const user = await admin_service.get_user_by_id(user_id);
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: user });
});

admin_router.patch("/users/:user_id/status", async (req: Request, res) => {
  const user_id = req.params.user_id as string;
  const { status } = req.body;

  if (
    !status ||
    !Object.values(AccountStatus).includes(status as AccountStatus)
  ) {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: `status is required and must be one of: ${Object.values(AccountStatus).join(", ")}`,
    });
  }

  const user = await admin_service.update_user_status(
    user_id,
    status as AccountStatus,
  );

  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    data: user,
    message: `User status updated to ${status}`,
  });
});

admin_router.patch("/users/:user_id/role", async (req: Request, res) => {
  const admin_id = req.user!.id;
  const user_id = req.params.user_id as string;
  const { role } = req.body;

  if (!role || !Object.values(Role).includes(role as Role)) {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: `role is required and must be one of: ${Object.values(Role).join(", ")}`,
    });
  }

  const user = await admin_service.update_user_role(
    admin_id,
    user_id,
    role as Role,
  );

  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    data: user,
    message: `User role updated to ${role}`,
  });
});

admin_router.delete("/users/:user_id", async (req: Request, res) => {
  const admin_id = req.user!.id;
  const user_id = req.params.user_id as string;

  await admin_service.delete_user(admin_id, user_id);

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

admin_router.get("/meals", validateRequest(PaginationSchema, "query"), async (req, res) => {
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
});

admin_router.get("/meals/pending", validateRequest(PaginationSchema, "query"), async (req, res) => {
  const { page, limit } = req.parsed.query as PaginationType;

  const result = await admin_service.get_pending_meals(page, limit);

  return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
});

admin_router.get("/meals/:meal_id", async (req, res) => {
  const meal = await admin_service.get_meal_by_id(req.params.meal_id);
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: meal });
});

admin_router.patch("/meals/:meal_id/approve", async (req: Request, res) => {
  const meal_id = req.params.meal_id as string;
  const admin_id = req.user!.id;
  const { is_public, is_approved = false, rejection_reason } = req.body;

  if (is_public === undefined || typeof is_public !== "boolean") {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "is_public (boolean) is required",
    });
  }

  if (typeof is_approved !== "boolean") {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "is_approved must be a boolean",
    });
  }

  if (
    !is_public &&
    rejection_reason !== undefined &&
    typeof rejection_reason !== "string"
  ) {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "rejection_reason must be a string",
    });
  }

  const meal = await admin_service.approve_meal(
    meal_id,
    is_public,
    is_approved,
    admin_id,
    rejection_reason,
  );

  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    data: meal,
    message: `Meal ${is_public ? (is_approved ? "approved and made public" : "made public") : "rejected"}`,
  });
});

// --- Ingredient Types ------------------------------------------------------

admin_router.get("/ingredient-types", validateRequest(PaginationSchema, "query"), async (req, res) => {
  const { page, limit } = req.parsed.query as PaginationType;
  const { search } = req.query as Record<string, string>;

  const result = await admin_service.get_ingredient_types(page, limit, search);
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
});

admin_router.post("/ingredient-types", async (req, res) => {
  const { name, description } = req.body;

  if (!name || typeof name !== "string" || name.trim() === "") {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "name is required",
    });
  }

  const type = await admin_service.create_ingredient_type(
    name.trim(),
    description,
  );
  return sendSuccess({ res, statusCode: StatusCodes.CREATED, data: type });
});

admin_router.patch("/ingredient-types/:id", async (req, res) => {
  const { id } = req.params;
  const { name, description } = req.body;

  if (name === undefined && description === undefined) {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "At least one of name or description is required",
    });
  }

  const type = await admin_service.update_ingredient_type(
    id,
    name,
    description,
  );
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: type });
});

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

admin_router.get("/allergies", validateRequest(PaginationSchema, "query"), async (req, res) => {
  const { page, limit } = req.parsed.query as PaginationType;
  const { search } = req.query as Record<string, string>;

  const result = await admin_service.get_allergies(page, limit, search);
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
});

admin_router.post("/allergies", async (req, res) => {
  const { name, description } = req.body;

  if (!name || typeof name !== "string" || name.trim() === "") {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "name is required",
    });
  }

  const allergy = await admin_service.create_allergy(name.trim(), description);
  return sendSuccess({ res, statusCode: StatusCodes.CREATED, data: allergy });
});

admin_router.patch("/allergies/:id", async (req, res) => {
  const { id } = req.params;
  const { name, description } = req.body;

  const allergy = await admin_service.update_allergy(id, name, description);
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: allergy });
});

admin_router.delete("/allergies/:id", async (req, res) => {
  const { id } = req.params;
  await admin_service.delete_allergy(id);
  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    message: "Allergy deleted",
  });
});

// --- Unit Conversions ------------------------------------------------------

admin_router.get("/unit-conversions", validateRequest(PaginationSchema, "query"), async (req, res) => {
  const { page, limit } = req.parsed.query as PaginationType;
  const { from_unit, to_unit } = req.query as Record<string, string>;

  const result = await admin_service.get_unit_conversions(page, limit, from_unit, to_unit);
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
});

admin_router.post("/unit-conversions", async (req, res) => {
  const { from_unit, to_unit, conversion_factor } = req.body;

  if (!from_unit || !to_unit) {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "from_unit and to_unit are required",
    });
  }
  if (typeof conversion_factor !== "number" || conversion_factor <= 0) {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "conversion_factor must be a positive number",
    });
  }

  const conversion = await admin_service.create_unit_conversion(
    from_unit,
    to_unit,
    conversion_factor,
  );
  return sendSuccess({
    res,
    statusCode: StatusCodes.CREATED,
    data: conversion,
  });
});

admin_router.patch("/unit-conversions/:id", async (req, res) => {
  const { id } = req.params;
  const { conversion_factor } = req.body;

  if (typeof conversion_factor !== "number" || conversion_factor <= 0) {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "conversion_factor must be a positive number",
    });
  }

  const conversion = await admin_service.update_unit_conversion(
    id,
    conversion_factor,
  );
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: conversion });
});

admin_router.delete("/unit-conversions/:id", async (req, res) => {
  const { id } = req.params;
  await admin_service.delete_unit_conversion(id);
  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    message: "Unit conversion deleted",
  });
});

// --- Reports ---------------------------------------------------------------

admin_router.get("/reports", validateRequest(PaginationSchema, "query"), async (req, res) => {
  const { page, limit } = req.parsed.query as PaginationType;
  const { meal_id } = req.query as Record<string, string>;

  const result = await admin_service.get_meal_reports(page, limit, meal_id);

  return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
});

admin_router.delete("/reports/:user_id/:meal_id", async (req, res) => {
  const { user_id, meal_id } = req.params;
  await admin_service.dismiss_report(user_id, meal_id);
  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    message: "Report dismissed",
  });
});

// --- AI Interactions -------------------------------------------------------

admin_router.get("/ai-interactions", validateRequest(PaginationSchema, "query"), async (req, res) => {
  const { page, limit } = req.parsed.query as PaginationType;
  const { user_id } = req.query as Record<string, string>;

  const result = await admin_service.get_ai_interactions(page, limit, user_id);
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
});

// --- Analytics -------------------------------------------------------------

admin_router.get("/analytics/user-growth", async (req, res) => {
  const { granularity = "daily", days = "30" } = req.query as Record<
    string,
    string
  >;

  if (!["daily", "weekly", "monthly"].includes(granularity)) {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "granularity must be one of: daily, weekly, monthly",
    });
  }

  const daysNum = Number(days);
  if (isNaN(daysNum) || daysNum < 1 || daysNum > 365) {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "days must be a number between 1 and 365",
    });
  }

  const result = await admin_service.get_user_growth(
    granularity as "daily" | "weekly" | "monthly",
    daysNum,
  );
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
});

admin_router.get("/analytics/meal-distribution", async (_req, res) => {
  const result = await admin_service.get_meal_distribution();
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
});

// --- Per-User Sub-Resources ------------------------------------------------

admin_router.get("/users/:user_id/stats", async (req, res) => {
  const { user_id } = req.params;
  const result = await admin_service.get_user_stats(user_id);
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
});

admin_router.get("/users/:user_id/reports", validateRequest(PaginationSchema, "query"), async (req: Request, res) => {
  const user_id = req.params.user_id as string;
  const { page, limit } = req.parsed.query as PaginationType;

  const result = await admin_service.get_user_meal_reports(user_id, page, limit);
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
});

admin_router.get("/users/:user_id/ai-reports", validateRequest(PaginationSchema, "query"), async (req: Request, res) => {
  const user_id = req.params.user_id as string;
  const { page, limit } = req.parsed.query as PaginationType;

  const result = await admin_service.get_user_ai_reports(user_id, page, limit);
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: result });
});

// --- Quick Actions ----------------------------------------------------------

admin_router.post("/actions/send-email", async (req: Request, res) => {
  const { user_id, subject, body } = req.body;

  if (!user_id || typeof user_id !== "string") {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "user_id is required",
    });
  }
  if (!subject || typeof subject !== "string" || subject.trim() === "") {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "subject is required",
    });
  }
  if (!body || typeof body !== "string" || body.trim() === "") {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "body is required",
    });
  }

  const result = await admin_service.send_admin_email(
    user_id,
    subject.trim(),
    body,
  );
  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    data: result,
    message: "Email queued",
  });
});

admin_router.post("/actions/send-notification", async (req: Request, res) => {
  const { user_id, title, body, data } = req.body;

  if (!user_id || typeof user_id !== "string") {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "user_id is required",
    });
  }
  if (!title || typeof title !== "string" || title.trim() === "") {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "title is required",
    });
  }
  if (!body || typeof body !== "string" || body.trim() === "") {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "body is required",
    });
  }
  if (data !== undefined && (typeof data !== "object" || Array.isArray(data))) {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "data must be a flat key-value object of strings",
    });
  }

  const result = await admin_service.send_admin_notification(
    user_id,
    title.trim(),
    body,
    data,
  );
  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    data: result,
    message: "Notification queued",
  });
});
