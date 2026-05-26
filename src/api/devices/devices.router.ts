import express, { type Request, Router } from "express";
import { auth_middleware } from "../../middleware/auth.middleware";
import { sendError, sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import { db } from "../../lib/db";
import { env } from "../../config/env";
import { send_notification } from "../../queues/reminder.publisher";
import { sendEmail } from "../../queues/email.publisher";
import { reset_password_token_template } from "../../lib/mail/templates/reset_password";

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

// POST /api/devices/debug/notify  — dev/test only: send a push notification to any user
if (env.server.env_type !== "production") {
  devices_router.post(
    "/debug/notify",
    auth_middleware,
    async (req: Request, res) => {
      const { user_id, title, body, data } = req.body;

      if (!user_id || !title || !body) {
        return sendError({
          res,
          statusCode: StatusCodes.BAD_REQUEST,
          message: "user_id, title, and body are required",
        });
      }

      if (
        data !== undefined &&
        (typeof data !== "object" || Array.isArray(data))
      ) {
        return sendError({
          res,
          statusCode: StatusCodes.BAD_REQUEST,
          message: "data must be a flat key-value object of strings",
        });
      }
      await send_notification(user_id, title, body, data);
      return sendSuccess({
        res,
        statusCode: StatusCodes.OK,
        message: "Notification queued",
      });
    },
  );
}

// POST /api/devices/debug/email  — dev/test only: send an  any user
if (env.server.env_type !== "production") {
  devices_router.post(
    "/debug/email",
    auth_middleware,
    async (req: Request, res) => {
      await sendEmail({
        to: req.user!.email,
        subject: "Hello",
        text: "Hi! there, this is an email test",
      });
      return sendSuccess({
        res,
        statusCode: StatusCodes.OK,
        message: "Email queued",
      });
    },
  );
}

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
