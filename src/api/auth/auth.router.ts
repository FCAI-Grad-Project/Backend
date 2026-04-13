import express, { Router } from "express";
import {
  auth_middleware,
  type AuthRequest,
} from "../../middleware/auth.middleware";

export const auth_router: Router = express.Router();

auth_router.post("/login", async (req, res) => {
  await login(req, res);
});

auth_router.post("/register", async (req, res) => {
  await register(req, res);
});

auth_router.post("/refresh", async (req, res) => {
  await refresh(req, res);
});

auth_router.post("/logout", async (req, res) => {
  await logout(req, res);
});

auth_router.post("/forgot-password", async (req, res) => {
  await forgot_password(req, res);
});

auth_router.post("/reset-password", async (req, res) => {
  await reset_password(req, res);
});

auth_router.post(
  "/req-email-verification",
  auth_middleware,
  async (req: AuthRequest, res) => {
    await request_email_verify(req, res);
  },
);

auth_router.post(
  "/change-password",
  auth_middleware,
  async (req: AuthRequest, res) => {
    await change_password(req, res);
  },
);

auth_router.post("/verify-email/", async (req, res) => {
  await verify_email(req, res);
});
