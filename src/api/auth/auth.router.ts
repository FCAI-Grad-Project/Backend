import express, { Router } from "express";
import {
  auth_middleware,
  type AuthRequest,
} from "../../middleware/auth.middleware";
import { AuthController } from "./auth.controller";

export const auth_router: Router = express.Router();
const controller = new AuthController();

auth_router.post("/login", async (req, res) => {
  await controller.login(req, res);
});

auth_router.post("/register", async (req, res) => {
  await controller.register(req, res);
});

auth_router.post("/refresh", async (req, res) => {
  await controller.refresh(req, res);
});

auth_router.post("/logout", async (req, res) => {
  await controller.logout(req, res);
});

auth_router.post("/forgot-password", async (req, res) => {
  await controller.forgot_password(req, res);
});

auth_router.post("/reset-password", async (req, res) => {
  await controller.reset_password(req, res);
});

auth_router.post(
  "/req-email-verification",
  auth_middleware,
  async (req: AuthRequest, res) => {
    await controller.request_email_verify(req, res);
  },
);

auth_router.post(
  "/change-password",
  auth_middleware,
  async (req: AuthRequest, res) => {
    await controller.change_password(req, res);
  },
);

auth_router.post("/verify-email/", async (req, res) => {
  await controller.verify_email(req, res);
});
