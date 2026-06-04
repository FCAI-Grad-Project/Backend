import type { Request, Response } from "express";
import jwt, { type SignOptions } from "jsonwebtoken";
import crypto from "crypto";
import { env } from "../../config/env";
import { sendError, sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import logger from "../../utils/logger";
import { AccountStatus } from "@prisma/client";
import { verify_token_template } from "../../lib/mail/templates/verify_email";
import { reset_password_token_template } from "../../lib/mail/templates/reset_password.ts";
import type { PrismaAuthRepository } from "../../repositories/prisma/PrismaAuthRepository";
import type { IEmailSender } from "../../interfaces/IEmailSender";
import type { IGoogleAuthClient } from "../../interfaces/IGoogleAuthClient";

const generate_access_token = (payload: {
  id: string;
  email: string;
  role: string;
}) => {
  const options: SignOptions = {
    expiresIn: env.auth.jwt_expires_in as SignOptions["expiresIn"],
  };
  return jwt.sign(payload, env.auth.jwt_secret, options);
};

const generate_refresh_token = () => crypto.randomBytes(64).toString("hex");

export class AuthController {
  constructor(
    private repo: PrismaAuthRepository,
    private sendEmail: IEmailSender,
    private googleClient: IGoogleAuthClient | null,
  ) {}

  async login(req: Request, res: Response) {
    const { email, password } = req.body;
    if (!email || !password)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Email and password are required",
      });

    const user = await this.repo.findUserByEmail(email);
    if (!user)
      return sendError({
        res,
        statusCode: StatusCodes.UNAUTHORIZED,
        message: "Invalid credentials",
      });
    if (user.account_status === AccountStatus.SUSPENDED)
      return sendError({
        res,
        statusCode: StatusCodes.FORBIDDEN,
        message: "Account is suspended. Please contact an admin",
      });
    if (user.account_status === AccountStatus.PENDING_VERIFICATION)
      return sendError({
        res,
        statusCode: StatusCodes.FORBIDDEN,
        message: "Please verify your email before logging in",
      });
    if (!user.hashed_password)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message:
          "This account uses Google sign-in. Please sign in with Google.",
      });

    const is_valid = await Bun.password.verify(password, user.hashed_password);
    if (!is_valid)
      return sendError({
        res,
        statusCode: StatusCodes.UNAUTHORIZED,
        message: "Invalid credentials",
      });

    const access_token = generate_access_token({
      id: user.id,
      email: user.email,
      role: user.role,
    });
    const refresh_token = generate_refresh_token();
    const expires_at = new Date(Date.now() + env.auth.refresh_expires_in);
    await this.repo.createSession(user.id, refresh_token, expires_at);

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: {
        access_token,
        refresh_token,
        user: { id: user.id, email: user.email, role: user.role },
      },
    });
  }

  async register(req: Request, res: Response) {
    const { email, password } = req.body;
    if (!email || !password)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Email and password are required",
      });

    const existing = await this.repo.findUserByEmail(email);
    if (existing)
      return sendError({
        res,
        statusCode: StatusCodes.CONFLICT,
        message: "Email already in use",
      });

    const hashed_password = await Bun.password.hash(password);
    const user = await this.repo.createUser({
      email,
      hashed_password,
      account_status: AccountStatus.PENDING_VERIFICATION,
    });

    const verify_token = crypto.randomBytes(32).toString("hex");
    const expires_at = new Date(
      Date.now() + env.auth.email_verify_token_expires_in,
    );
    await this.repo.createToken(
      user.id,
      verify_token,
      "EMAIL_VERIFICATION",
      expires_at,
    );

    if (env.server.env_type === "development")
      logger.debug(
        `[DEV] Email verification token for ${email}: ${verify_token}`,
      );
    if (env.server.env_type === "production") {
      await this.sendEmail({
        to: user.email,
        subject: "Verify your email",
        html: verify_token_template(verify_token),
      });
    }

    return sendSuccess({
      res,
      statusCode: StatusCodes.CREATED,
      data: { user: { id: user.id, email: user.email } },
      message: "User registered successfully",
    });
  }

  async refresh(req: Request, res: Response) {
    const { refresh_token } = req.body;
    if (!refresh_token)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Refresh token is required",
      });

    const session = await this.repo.findSessionWithUser(refresh_token);
    if (!session || session.expires_at < new Date())
      return sendError({
        res,
        statusCode: StatusCodes.UNAUTHORIZED,
        message: "Invalid or expired refresh token",
      });
    if (session.user.account_status !== AccountStatus.ACTIVE)
      return sendError({
        res,
        statusCode: StatusCodes.FORBIDDEN,
        message: "Account is not active",
      });

    if (session.used_at) {
      await this.repo.deleteSessionsByUser(session.user_id);
      return sendError({
        res,
        statusCode: StatusCodes.UNAUTHORIZED,
        message: "Token reuse detected. All sessions invalidated",
      });
    }

    const consumed = await this.repo.markSessionUsed(session.id);
    if (consumed.count === 0) {
      await this.repo.deleteSessionsByUser(session.user_id);
      return sendError({
        res,
        statusCode: StatusCodes.UNAUTHORIZED,
        message: "Token reuse detected. All sessions invalidated",
      });
    }

    const new_refresh_token = generate_refresh_token();
    const expires_at = new Date(Date.now() + env.auth.refresh_expires_in);
    await this.repo.createSession(
      session.user_id,
      new_refresh_token,
      expires_at,
    );

    const access_token = generate_access_token({
      id: session.user.id,
      email: session.user.email,
      role: session.user.role,
    });
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: { access_token, refresh_token: new_refresh_token },
    });
  }

  async logout(req: Request, res: Response) {
    const { refresh_token } = req.body;
    if (!refresh_token)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Refresh token is required",
      });
    await this.repo.deleteSessionsByToken(refresh_token);
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Logged out successfully",
    });
  }

  async forgot_password(req: Request, res: Response) {
    const { email } = req.body;
    if (!email)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Email is required",
      });

    const user = await this.repo.findUserByEmail(email);
    if (!user)
      return sendSuccess({
        res,
        statusCode: StatusCodes.OK,
        message: "If that email exists, a reset link has been sent",
      });

    const recent = await this.repo.findRecentToken(
      user.id,
      "PASSWORD_RESET",
      new Date(Date.now() - env.auth.token_resend_cooldown),
    );
    if (recent)
      return sendSuccess({
        res,
        statusCode: StatusCodes.OK,
        message: "If that email exists, a reset link has been sent",
      });

    const reset_token = crypto.randomBytes(32).toString("hex");
    const expires_at = new Date(
      Date.now() + env.auth.password_reset_token_expires_in,
    );
    await this.repo.deleteTokensByType(user.id, "PASSWORD_RESET");
    await this.repo.createToken(
      user.id,
      reset_token,
      "PASSWORD_RESET",
      expires_at,
    );

    if (env.server.env_type === "development")
      logger.debug(`[DEV] Password reset token for ${email}: ${reset_token}`);
    if (env.server.env_type === "production") {
      await this.sendEmail({
        to: user.email,
        subject: "Email Verification",
        html: reset_password_token_template(reset_token),
      });
    }
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "If that email exists, a reset link has been sent",
    });
  }

  async reset_password(req: Request, res: Response) {
    const { token, new_password } = req.body;
    if (!token || !new_password)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Token and new password are required",
      });

    const record = await this.repo.findToken(token, "PASSWORD_RESET");
    if (!record || record.expires_at < new Date() || record.used_at)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Invalid or expired reset token",
      });

    const hashed_password = await Bun.password.hash(new_password);
    await this.repo.resetPassword(record.id, record.user_id, hashed_password);
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Password reset successfully",
    });
  }

  async request_email_verify(req: Request, res: Response) {
    const { email } = req.body;
    if (!email)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Email is required",
      });

    const user = await this.repo.findUserByEmail(email);
    if (!user || user.account_status !== AccountStatus.PENDING_VERIFICATION)
      return sendSuccess({
        res,
        statusCode: StatusCodes.OK,
        message:
          "If that email is pending verification, a new Token has been sent",
      });

    const recent = await this.repo.findRecentToken(
      user.id,
      "EMAIL_VERIFICATION",
      new Date(Date.now() - env.auth.token_resend_cooldown),
    );
    if (recent)
      return sendSuccess({
        res,
        statusCode: StatusCodes.OK,
        message:
          "If that email is pending verification, a new link has been sent",
      });

    const verify_token = crypto.randomBytes(32).toString("hex");
    const expires_at = new Date(
      Date.now() + env.auth.email_verify_token_expires_in,
    );
    await this.repo.deleteTokensByType(user.id, "EMAIL_VERIFICATION");
    await this.repo.createToken(
      user.id,
      verify_token,
      "EMAIL_VERIFICATION",
      expires_at,
    );

    if (env.server.env_type === "development")
      logger.debug(
        `[DEV] Re-sent verification token for ${email}: ${verify_token}`,
      );
    if (env.server.env_type === "production") {
      await this.sendEmail({
        to: user.email,
        subject: "Verify your email",
        html: verify_token_template(verify_token),
      });
    }
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message:
        "If that email is pending verification, a new Token has been sent",
    });
  }

  async verify_email(req: Request, res: Response) {
    const { token } = req.body;
    if (!token)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Token is required",
      });

    const record = await this.repo.findToken(token, "EMAIL_VERIFICATION");
    if (!record || record.expires_at < new Date() || record.used_at)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Invalid or expired verification token",
      });

    await this.repo.verifyEmail(record.id, record.user_id);
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Email verified successfully. You can now log in.",
    });
  }

  async change_password(req: Request, res: Response) {
    const user_id = req.user!.id;
    const { current_password, new_password } = req.body;
    if (!current_password || !new_password)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Current and new passwords are required",
      });

    const user = await this.repo.findUserById(user_id);
    if (!user)
      return sendError({
        res,
        statusCode: StatusCodes.NOT_FOUND,
        message: "User not found",
      });
    if (!user.hashed_password)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message:
          "This account uses Google sign-in and has no password to change.",
      });

    const is_valid = await Bun.password.verify(
      current_password,
      user.hashed_password,
    );
    if (!is_valid)
      return sendError({
        res,
        statusCode: StatusCodes.UNAUTHORIZED,
        message: "Current password is incorrect",
      });
    if (current_password === new_password)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "New password must differ from current password",
      });

    const hashed_password = await Bun.password.hash(new_password);
    await this.repo.changePassword(user_id, hashed_password);
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Password changed successfully. Please log in again.",
    });
  }

  async google_token(req: Request, res: Response) {
    if (!this.googleClient)
      return sendError({
        res,
        statusCode: StatusCodes.SERVICE_UNAVAILABLE,
        message: "Google OAuth is not configured",
      });
    const { id_token } = req.body;
    if (!id_token)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "id_token is required",
      });

    let google_user: { sub: string; email: string; name?: string };
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken: id_token,
        audience: env.google!.client_id,
      });
      const payload = ticket.getPayload()!;
      google_user = {
        sub: payload.sub,
        email: payload.email!,
        name: payload.name,
      };
    } catch {
      return sendError({
        res,
        statusCode: StatusCodes.UNAUTHORIZED,
        message: "Invalid Google token",
      });
    }
    return this.#sign_in_with_google(res, google_user);
  }

  async google_redirect(_req: Request, res: Response) {
    if (!this.googleClient)
      return sendError({
        res,
        statusCode: StatusCodes.SERVICE_UNAVAILABLE,
        message: "Google OAuth is not configured",
      });
    const url = this.googleClient.generateAuthUrl({
      access_type: "offline",
      scope: ["openid", "email", "profile"],
    });
    res.redirect(url);
  }

  async google_callback(req: Request, res: Response) {
    if (!this.googleClient)
      return sendError({
        res,
        statusCode: StatusCodes.SERVICE_UNAVAILABLE,
        message: "Google OAuth is not configured",
      });
    const { code } = req.query as { code?: string };
    if (!code)
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Missing authorization code",
      });

    let google_user: { sub: string; email: string; name?: string };
    try {
      const { tokens } = await this.googleClient.getToken(code);
      this.googleClient.setCredentials(tokens);
      const ticket = await this.googleClient.verifyIdToken({
        idToken: tokens.id_token!,
        audience: env.google!.client_id,
      });
      const payload = ticket.getPayload()!;
      google_user = {
        sub: payload.sub,
        email: payload.email!,
        name: payload.name,
      };
    } catch {
      return sendError({
        res,
        statusCode: StatusCodes.UNAUTHORIZED,
        message: "Failed to exchange Google authorization code",
      });
    }
    return this.#sign_in_with_google(res, google_user);
  }

  async #sign_in_with_google(
    res: Response,
    google_user: { sub: string; email: string; name?: string },
  ) {
    const existing_oauth = await this.repo.findOAuthAccount(
      "google",
      google_user.sub,
    );

    if (existing_oauth) {
      const user = existing_oauth.user;
      if (user.account_status === AccountStatus.SUSPENDED)
        return sendError({
          res,
          statusCode: StatusCodes.FORBIDDEN,
          message: "Account is suspended. Please contact an admin",
        });
      return this.#issue_tokens(res, user);
    }

    let user = await this.repo.findUserByEmail(google_user.email);
    if (user) {
      if (user.account_status === AccountStatus.SUSPENDED)
        return sendError({
          res,
          statusCode: StatusCodes.FORBIDDEN,
          message: "Account is suspended. Please contact an admin",
        });
      await this.repo.linkOAuthAccount(user.id, "google", google_user.sub);
    } else {
      user = await this.repo.createUserWithOAuth({
        email: google_user.email,
        account_status: AccountStatus.ACTIVE,
        provider: "google",
        provider_user_id: google_user.sub,
      });
    }

    return this.#issue_tokens(res, user);
  }

  async #issue_tokens(
    res: Response,
    user: { id: string; email: string; role: string },
  ) {
    const access_token = generate_access_token({
      id: user.id,
      email: user.email,
      role: user.role,
    });
    const refresh_token = generate_refresh_token();
    const expires_at = new Date(Date.now() + env.auth.refresh_expires_in);
    await this.repo.createSession(user.id, refresh_token, expires_at);
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: {
        access_token,
        refresh_token,
        user: { id: user.id, email: user.email, role: user.role },
      },
    });
  }
}
