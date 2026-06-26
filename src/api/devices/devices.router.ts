import express, { type Request, Router } from "express";
import { auth_middleware } from "../../middleware/auth.middleware";
import { sendError, sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { env } from "../../config/env";
import { DeviceService } from "./device.service";
import { PrismaDeviceRepository } from "../../repositories/prisma/PrismaDeviceRepository";
import { PrismaUserRepository } from "../../repositories/prisma/PrismaUserRepository";
import { emailSender, makeNotificationService } from "../../queues";
import { db } from "../../lib/db";
import { AppError } from "../../errors/app.error";
import { validateRequest } from "../../middleware/validateRequest";
import {
  RegisterTokenSchema,
  RemoveTokenSchema,
} from "../../models/DTOs/device.types";

const device_service = new DeviceService(
  new PrismaDeviceRepository(db),
  makeNotificationService(new PrismaUserRepository(db)),
  emailSender,
);

export const devices_router: Router = express.Router();

devices_router.post("/token", auth_middleware, validateRequest(RegisterTokenSchema), async (req: Request, res) => {
  const { token, platform } = req.body;
  try {
    await device_service.registerToken(req.user!.id, token, platform);
    return sendSuccess({ res, statusCode: StatusCodes.OK, message: "Device token registered" });
  } catch (err) {
    if (err instanceof AppError)
      return sendError({ res, statusCode: err.statusCode, message: err.message });
    return sendError({ res, statusCode: StatusCodes.INTERNAL_SERVER_ERROR, errors: [err as Error] });
  }
});

if (env.server.env_type !== "production") {
  devices_router.post("/debug/notify", auth_middleware, async (req: Request, res) => {
    const { user_id, title, body, data } = req.body;
    if (!user_id || !title || !body) {
      return sendError({ res, statusCode: StatusCodes.BAD_REQUEST, message: "user_id, title, and body are required" });
    }
    if (data !== undefined && (typeof data !== "object" || Array.isArray(data))) {
      return sendError({ res, statusCode: StatusCodes.BAD_REQUEST, message: "data must be a flat key-value object of strings" });
    }
    await device_service.sendDebugNotification(user_id, title, body, data);
    return sendSuccess({ res, statusCode: StatusCodes.OK, message: "Notification queued" });
  });

  devices_router.post("/debug/email", auth_middleware, async (req: Request, res) => {
    await device_service.sendDebugEmail(req.user!.email);
    return sendSuccess({ res, statusCode: StatusCodes.OK, message: "Email queued" });
  });
}

devices_router.delete("/token", auth_middleware, validateRequest(RemoveTokenSchema), async (req: Request, res) => {
  const { token } = req.body;
  try {
    await device_service.removeToken(req.user!.id, token);
    return sendSuccess({ res, statusCode: StatusCodes.OK, message: "Device token removed" });
  } catch (err) {
    if (err instanceof AppError)
      return sendError({ res, statusCode: err.statusCode, message: err.message });
    return sendError({ res, statusCode: StatusCodes.INTERNAL_SERVER_ERROR, errors: [err as Error] });
  }
});
