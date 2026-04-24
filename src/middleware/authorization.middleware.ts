import type { Request, Response, NextFunction } from "express";
import { Role } from "@prisma/client";
import { sendError } from "../utils/send_response";
import { StatusCodes } from "http-status-codes";
import type { AuthRequest } from "./auth.middleware";

// ─── Types ────────────────────────────────────────────────────────────────────

/**
 * Any Prisma delegate that has a findUnique method.
 * This covers every model in your schema.
 */
type PrismaDelegate = {
  findUnique: (args: {
    where: { id: string };
    select: Record<string, boolean>;
  }) => Promise<Record<string, unknown> | null>;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function requireAuth(req: AuthRequest, res: Response): boolean {
  if (!req.user) {
    sendError({
      res,
      statusCode: StatusCodes.UNAUTHORIZED,
      message: "Unauthenticated",
    });
    return false;
  }
  return true;
}

// ─── onlyAdmin ────────────────────────────────────────────────────────────────

/**
 * @example
 * router.post("/meals/:id/approve", onlyAdmin, approveMeal);
 */
export function onlyAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!requireAuth(req, res)) return;

  if (req.user!.role !== Role.ADMIN) {
    return sendError({
      res,
      statusCode: StatusCodes.FORBIDDEN,
      message: "Forbidden. Admins only.",
    });
  }

  next();
}

// ─── adminOrCreator ───────────────────────────────────────────────────────────

/**
 * Passes if the user is an ADMIN, or owns the resource.
 *
 * @param delegate     - Prisma model delegate  (e.g. prisma.meal)
 * @param ownerField   - The field on that model that holds the owner's user ID
 * @param idParam      - Route param for the record PK (default: "id")
 *
 * @example
 * // Meal uses `created_by`
 * router.patch("/meals/:id", adminOrCreator(prisma.meal, "created_by"), updateMeal);
 *
 * // MealPlan uses `user_id`
 * router.delete("/meal-plans/:id", adminOrCreator(prisma.mealPlan, "user_id"), deletePlan);
 *
 * // DailyLog with a non-default PK param
 * router.delete("/logs/:logId", adminOrCreator(prisma.dailyLog, "user_id", "logId"), deleteLog);
 */
export function adminOrCreator(
  delegate: PrismaDelegate,
  ownerField: string,
  idParam = "id",
) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!requireAuth(req, res)) return;

    // Admins always pass — no DB hit needed.
    if (req.user!.role === Role.ADMIN) {
      next();
      return;
    }

    const recordId = req.params[idParam];
    if (!recordId) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: `Missing route param: ${idParam}`,
      });
    }

    try {
      const record = await delegate.findUnique({
        where: { id: recordId },
        select: { [ownerField]: true },
      });

      if (!record) {
        return sendError({
          res,
          statusCode: StatusCodes.NOT_FOUND,
          message: "Resource not found.",
        });
      }

      if (record[ownerField] !== req.user!.id) {
        return sendError({
          res,
          statusCode: StatusCodes.FORBIDDEN,
          message: "FORBIDDEN",
        });
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

// ─── adminOrSelf ──────────────────────────────────────────────────────────────

/**
 * Passes if the user is an ADMIN, or the route param matches their own ID.
 * No DB hit — useful for profile/settings routes.
 *
 * @example
 * router.patch("/users/:userId/settings", adminOrSelf("userId"), updateSettings);
 */
export function adminOrSelf(paramName = "userId") {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!requireAuth(req, res)) return;

    if (req.user!.role === Role.ADMIN) {
      next();
      return;
    }

    const targetId = req.params[paramName];
    if (!targetId) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: `Missing route param: ${paramName}`,
      });
    }

    if (req.user!.id !== targetId) {
      return sendError({
        res,
        statusCode: StatusCodes.FORBIDDEN,
        message: "FORBIDDEN",
      });
    }

    next();
  };
}
