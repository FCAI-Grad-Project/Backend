import express, { type Request, Router } from "express";
import { auth_middleware } from "../../middleware/auth.middleware";
import { auth_limiter } from "../../middleware/rateLimiter";
import { AuthController } from "./auth.controller";
import { PrismaAuthRepository } from "../../repositories/prisma/PrismaAuthRepository";
import { emailSender } from "../../queues";
import { db } from "../../lib/db";
import { env } from "../../config/env";
import { OAuth2Client } from "google-auth-library";
import { get_token_version } from "../../lib/redis";
import { validateRequest } from "../../middleware/validateRequest";
import {
  LoginSchema,
  RegisterSchema,
  RefreshTokenSchema,
  LogoutSchema,
  ForgotPasswordSchema,
  ResetPasswordSchema,
  RequestEmailVerifySchema,
  VerifyEmailSchema,
  ChangePasswordSchema,
  GoogleTokenSchema,
  GoogleCallbackQuerySchema,
} from "../../models/DTOs";

export const auth_router: Router = express.Router();

const googleClient = env.google
  ? new OAuth2Client(
      env.google.client_id,
      env.google.client_secret,
      env.google.redirect_uri,
    )
  : null;

const controller = new AuthController(
  new PrismaAuthRepository(db),
  emailSender,
  googleClient as any,
  get_token_version,
);

auth_router.post(
  "/login",
  auth_limiter,
  validateRequest(LoginSchema),
  async (req, res) => {
    await controller.login(req, res);
  },
);
auth_router.post(
  "/register",
  auth_limiter,
  validateRequest(RegisterSchema),
  async (req, res) => {
    await controller.register(req, res);
  },
);
auth_router.post(
  "/refresh",
  validateRequest(RefreshTokenSchema),
  async (req, res) => {
    await controller.refresh(req, res);
  },
);
auth_router.post("/logout", validateRequest(LogoutSchema), async (req, res) => {
  await controller.logout(req, res);
});
auth_router.post(
  "/forgot-password",
  auth_limiter,
  validateRequest(ForgotPasswordSchema),
  async (req, res) => {
    await controller.forgot_password(req, res);
  },
);
auth_router.post(
  "/reset-password",
  auth_limiter,
  validateRequest(ResetPasswordSchema),
  async (req, res) => {
    await controller.reset_password(req, res);
  },
);
auth_router.post(
  "/req-email-verification",
  auth_limiter,
  validateRequest(RequestEmailVerifySchema),
  async (req: Request, res) => {
    await controller.request_email_verify(req, res);
  },
);
auth_router.post(
  "/verify-email/",
  validateRequest(VerifyEmailSchema),
  async (req, res) => {
    await controller.verify_email(req, res);
  },
);
auth_router.post(
  "/change-password",
  auth_middleware,
  validateRequest(ChangePasswordSchema),
  async (req: Request, res) => {
    await controller.change_password(req, res);
  },
);
auth_router.post(
  "/google/token",
  validateRequest(GoogleTokenSchema),
  async (req, res) => {
    await controller.google_token(req, res);
  },
);
auth_router.get("/google", async (req, res) => {
  await controller.google_redirect(req, res);
});
auth_router.get(
  "/google/callback",
  validateRequest(GoogleCallbackQuerySchema, "query"),
  async (req, res) => {
    await controller.google_callback(req, res);
  },
);
