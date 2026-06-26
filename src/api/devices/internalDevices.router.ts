import express, { type Request, Router } from "express";
import { internal_auth_middleware } from "../../middleware/internalAuth.middleware";
import { sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { DeviceService } from "./device.service";
import { PrismaDeviceRepository } from "../../repositories/prisma/PrismaDeviceRepository";
import { PrismaUserRepository } from "../../repositories/prisma/PrismaUserRepository";
import { emailSender, makeNotificationService } from "../../queues";
import { db } from "../../lib/db";

const device_service = new DeviceService(
  new PrismaDeviceRepository(db),
  makeNotificationService(new PrismaUserRepository(db)),
  emailSender,
);

export const internal_devices_router: Router = express.Router();

internal_devices_router.use(internal_auth_middleware);

// Fetch all device tokens for a user (used by the push-notification worker).
internal_devices_router.get("/tokens/:user_id", async (req: Request, res) => {
  const tokens = await device_service.getUserTokens(
    req.params.user_id as string,
  );
  return sendSuccess({ res, statusCode: StatusCodes.OK, data: { tokens } });
});

// Delete stale tokens (rejected by the push provider) for a given user.
internal_devices_router.delete(
  "/tokens/:user_id",
  async (req: Request, res) => {
    const { tokens } = req.body;
    await device_service.removeStaleTokens(
      req.params.user_id as string,
      tokens,
    );
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Stale tokens removed",
    });
  },
);
