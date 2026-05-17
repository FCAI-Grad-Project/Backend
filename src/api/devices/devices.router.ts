import express, { type Request, Router } from "express";
import { auth_middleware } from "../../middleware/auth.middleware";
import { sendError, sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { db } from "../../lib/db";

export const devices_router: Router = express.Router();

// POST /api/devices/token  — register or refresh an FCM device token
devices_router.post("/token", auth_middleware, async (req: Request, res) => {
  const { token, platform } = req.body;
  const user_id = req.user!.id;

  if (!token || !platform) {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "token and platform are required",
    });
  }

  if (platform !== "android" && platform !== "ios" && platform !== "web") {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "platform must be 'android' or 'ios' or web",
    });
  }

  // Upsert: if the token already exists (same device re-registering), just update the user link
  await db.deviceToken.upsert({
    where: { token },
    update: { user_id, platform },
    create: { user_id, token, platform },
  });

  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    message: "Device token registered",
  });
});

// DELETE /api/devices/token  — unregister on logout
devices_router.delete("/token", auth_middleware, async (req: Request, res) => {
  const { token } = req.body;
  const user_id = req.user!.id;

  if (!token) {
    return sendError({
      res,
      statusCode: StatusCodes.BAD_REQUEST,
      message: "token is required",
    });
  }

  await db.deviceToken.deleteMany({ where: { token, user_id } });

  return sendSuccess({
    res,
    statusCode: StatusCodes.OK,
    message: "Device token removed",
  });
});
