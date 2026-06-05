import type { Request, Response, NextFunction } from "express";
import { Role } from "../models/enums";
import { sendError } from "../utils/send_response";
import { StatusCodes } from "http-status-codes";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function requireAuth(req: Request, res: Response): boolean {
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
export function onlyAdmin(req: Request, res: Response, next: NextFunction) {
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
 * @param getOwnerId   - Returns the owner's user ID for a given record ID, or null if not found
 * @param idParam      - Route param for the record PK (default: "id")
 *
 * @example
 * router.patch("/meals/:meal_id", adminOrCreator((id) => meal_repo.getOwnerId(id), "meal_id"), updateMeal);
 */
export function adminOrCreator(
  getOwnerId: (id: string) => Promise<string | null | undefined>,
  idParam = "id",
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!requireAuth(req, res)) return;

    // Admins always pass — no DB hit needed.
    if (req.user!.role === Role.ADMIN) {
      next();
      return;
    }

    const recordId = req.params[idParam];
    if (!recordId || Array.isArray(recordId)) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: `Missing route param: ${idParam}`,
      });
    }

    try {
      const ownerId = await getOwnerId(recordId);

      if (ownerId === undefined) {
        return sendError({
          res,
          statusCode: StatusCodes.NOT_FOUND,
          message: "Resource not found.",
        });
      }

      if (ownerId !== req.user!.id) {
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
  return async (req: Request, res: Response, next: NextFunction) => {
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
