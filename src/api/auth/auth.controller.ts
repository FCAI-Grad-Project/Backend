import type { Request, Response } from "express";
import jwt, { type SignOptions } from "jsonwebtoken";
import crypto from "crypto";
import { OAuth2Client } from "google-auth-library";
import { env } from "../../config/env";
import { db } from "../../lib/db";
import { sendError, sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import logger from "../../utils/logger";
import { sendEmail } from "../../queues/email.publisher";
import { verify_token_template } from "../../lib/mail/templates/verify_email";
import { reset_password_token_template } from "../../lib/mail/templates/reset_password.ts";
import { AccountStatus } from "@prisma/client";

const get_google_client = (() => {
  let client: OAuth2Client | null = null;
  return () => {
    if (!env.google) return null;
    if (!client) client = new OAuth2Client(env.google.client_id, env.google.client_secret, env.google.redirect_uri);
    return client;
  };
})();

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
  // POST /login
  async login(req: Request, res: Response) {
    const { email, password } = req.body;

    if (!email || !password) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Email and password are required",
      });
    }

    const user = await db.user.findUnique({
      where: { email },
    });

    if (!user) {
      return sendError({
        res,
        statusCode: StatusCodes.UNAUTHORIZED,
        message: "Invalid credentials",
      });
    }

    if (user.account_status === AccountStatus.SUSPENDED) {
      return sendError({
        res,
        statusCode: StatusCodes.FORBIDDEN,
        message: "Account is suspended. Please contact an admin",
      });
    }

    if (user.account_status === AccountStatus.PENDING_VERIFICATION) {
      return sendError({
        res,
        statusCode: StatusCodes.FORBIDDEN,
        message: "Please verify your email before logging in",
      });
    }

    if (!user.hashed_password) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message:
          "This account uses Google sign-in. Please sign in with Google.",
      });
    }

    const is_valid = await Bun.password.verify(password, user.hashed_password);
    if (!is_valid) {
      return sendError({
        res,
        statusCode: StatusCodes.UNAUTHORIZED,
        message: "Invalid credentials",
      });
    }

    const access_token = generate_access_token({
      id: user.id,
      email: user.email,
      role: user.role,
    });

    const refresh_token = generate_refresh_token();
    const expires_at = new Date(Date.now() + env.auth.refresh_expires_in);

    await db.session.create({
      data: {
        user_id: user.id,
        refresh_token,
        expires_at,
      },
    });
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: {
        access_token,
        refresh_token,
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
        },
      },
    });
  }

  // POST /register
  async register(req: Request, res: Response) {
    const { email, password } = req.body;

    if (!email || !password) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Email and password are required",
      });
    }

    const existing = await db.user.findUnique({ where: { email } });
    if (existing) {
      return sendError({
        res,
        statusCode: StatusCodes.CONFLICT,
        message: "Email already in use",
      });
    }

    const hashed_password = await Bun.password.hash(password);

    const user = await db.user.create({
      data: {
        email,
        hashed_password,
        account_status: AccountStatus.PENDING_VERIFICATION,
      },
    });

    const verify_token = crypto.randomBytes(32).toString("hex");
    const expires_at = new Date(
      Date.now() + env.auth.email_verify_token_expires_in,
    );

    await db.token.create({
      data: {
        user_id: user.id,
        token: verify_token,
        type: "EMAIL_VERIFICATION",
        expires_at,
      },
    });

    if (env.server.env_type === "development") {
      logger.debug(
        `[DEV] Email verification token for ${email}: ${verify_token}`,
      );
    }
    if (env.server.env_type === "production") {
      await sendEmail({
        to: user.email,
        subject: "Verify your email",
        html: verify_token_template(verify_token),
      });
    }

    return sendSuccess({
      res,
      statusCode: StatusCodes.CREATED,
      data: {
        user: { id: user.id, email: user.email },
      },
      message: "User registered successfully",
    });
  }

  // POST /refresh
  async refresh(req: Request, res: Response) {
    const { refresh_token } = req.body;

    if (!refresh_token) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Refresh token is required",
      });
    }

    const session = await db.session.findFirst({
      where: { refresh_token },
      include: { user: true },
    });

    if (!session || session.expires_at < new Date()) {
      return sendError({
        res,
        statusCode: StatusCodes.UNAUTHORIZED,
        message: "Invalid or expired refresh token",
      });
    }

    if (session.user.account_status !== AccountStatus.ACTIVE) {
      return sendError({
        statusCode: StatusCodes.FORBIDDEN,
        res,
        message: "Account is not active",
      });
    }

    // Detect reuse: token was already rotated (used_at is set) but somehow replayed
    if (session.used_at) {
      // Possible token theft — invalidate ALL sessions for this user
      await db.session.deleteMany({ where: { user_id: session.user_id } });
      return sendError({
        res,
        statusCode: StatusCodes.UNAUTHORIZED,
        message: "Token reuse detected. All sessions invalidated",
      });
    }

    const new_refresh_token = generate_refresh_token();
    const expires_at = new Date(Date.now() + env.auth.refresh_expires_in);

    const consumed = await db.session.updateMany({
      where: { id: session.id, used_at: null },
      data: { used_at: new Date() },
    });

    if (consumed.count === 0) {
      await db.session.deleteMany({ where: { user_id: session.user_id } });
      return sendError({
        res,
        statusCode: StatusCodes.UNAUTHORIZED,
        message: "Token reuse detected. All sessions invalidated",
      });
    }

    await db.session.create({
      data: {
        user_id: session.user_id,
        refresh_token: new_refresh_token,
        expires_at,
      },
    });

    const access_token = generate_access_token({
      id: session.user.id,
      email: session.user.email,
      role: session.user.role,
    });

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      data: {
        access_token,
        refresh_token: new_refresh_token,
      },
    });
  }

  // POST /logout
  async logout(req: Request, res: Response) {
    const { refresh_token } = req.body;

    if (!refresh_token) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Refresh token is required",
      });
    }

    await db.session.deleteMany({ where: { refresh_token } });

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Logged out successfully",
    });
  }

  // POST /forgot-password
  async forgot_password(req: Request, res: Response) {
    const { email } = req.body;

    if (!email) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Email is required",
      });
    }

    const user = await db.user.findUnique({ where: { email } });

    // Always respond 200 to prevent email enumeration
    if (!user) {
      return sendSuccess({
        res,
        statusCode: StatusCodes.OK,
        message: "If that email exists, a reset link has been sent",
      });
    }

    // Prevent spam: if a non-expired token was issued in the last 60 seconds, silently skip
    const recent = await db.token.findFirst({
      where: {
        user_id: user.id,
        type: "PASSWORD_RESET",
        expires_at: { gt: new Date() },
        created_at: {
          gt: new Date(Date.now() - env.auth.token_resend_cooldown),
        },
      },
    });
    if (recent) {
      return sendSuccess({
        res,
        statusCode: StatusCodes.OK,
        message: "If that email exists, a reset link has been sent",
      });
    }

    const reset_token = crypto.randomBytes(32).toString("hex");
    const expires_at = new Date(
      Date.now() + env.auth.password_reset_token_expires_in,
    );

    await db.token.deleteMany({
      where: {
        user_id: user.id,
        type: "PASSWORD_RESET",
      },
    });

    await db.token.create({
      data: {
        user_id: user.id,
        token: reset_token,
        type: "PASSWORD_RESET",
        expires_at,
      },
    });

    if (env.server.env_type === "development") {
      logger.debug(`[DEV] Password reset token for ${email}: ${reset_token}`);
    }
    if (env.server.env_type === "production") {
      await sendEmail({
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

  // POST /reset-password
  async reset_password(req: Request, res: Response) {
    const { token, new_password } = req.body;

    if (!token || !new_password) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Token and new password are required",
      });
    }

    const record = await db.token.findFirst({
      where: { token, type: "PASSWORD_RESET" },
    });

    if (!record || record.expires_at < new Date() || record.used_at) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Invalid or expired reset token",
      });
    }

    const hashed_password = await Bun.password.hash(new_password);

    // Mark token used and update password atomically
    await db.$transaction([
      db.token.update({
        where: { id: record.id },
        data: { used_at: new Date() },
      }),
      db.user.update({
        where: { id: record.user_id },
        data: { hashed_password },
      }),
      db.session.deleteMany({ where: { user_id: record.user_id } }),
    ]);
    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Password reset successfully",
    });
  }

  // POST /req-email-verification  [protected]
  async request_email_verify(req: Request, res: Response) {
    const { email } = req.body;

    if (!email) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Email is required",
      });
    }

    // Always 200 to prevent enumeration
    const user = await db.user.findUnique({ where: { email } });
    if (!user || user.account_status !== AccountStatus.PENDING_VERIFICATION) {
      return sendSuccess({
        res,
        statusCode: StatusCodes.OK,
        message:
          "If that email is pending verification, a new Token has been sent",
      });
    }

    // Cooldown: don't re-send if a token was issued in the last 60 seconds
    const recent = await db.token.findFirst({
      where: {
        user_id: user.id,
        type: "EMAIL_VERIFICATION",
        expires_at: { gt: new Date() },
        created_at: {
          gt: new Date(Date.now() - env.auth.token_resend_cooldown),
        },
      },
    });
    if (recent) {
      return sendSuccess({
        res,
        statusCode: StatusCodes.OK,
        message:
          "If that email is pending verification, a new link has been sent",
      });
    }

    const verify_token = crypto.randomBytes(32).toString("hex");
    const expires_at = new Date(
      Date.now() + env.auth.email_verify_token_expires_in,
    );

    await db.token.deleteMany({
      where: { user_id: user.id, type: "EMAIL_VERIFICATION" },
    });
    await db.token.create({
      data: {
        user_id: user.id,
        token: verify_token,
        type: "EMAIL_VERIFICATION",
        expires_at,
      },
    });

    if (env.server.env_type === "development") {
      logger.debug(
        `[DEV] Re-sent verification token for ${email}: ${verify_token}`,
      );
    }
    if (env.server.env_type === "production") {
      await sendEmail({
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

  // POST /verify-email
  async verify_email(req: Request, res: Response) {
    const { token } = req.body;

    if (!token) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Token is required",
      });
    }

    const record = await db.token.findFirst({
      where: { token, type: "EMAIL_VERIFICATION" },
    });

    if (!record || record.expires_at < new Date() || record.used_at) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Invalid or expired verification token",
      });
    }

    await db.$transaction([
      db.token.update({
        where: { id: record.id },
        data: { used_at: new Date() },
      }),
      db.user.update({
        where: { id: record.user_id },
        data: { account_status: AccountStatus.ACTIVE },
      }),
    ]);

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Email verified successfully. You can now log in.",
    });
  }

  // POST /change-password  [protected]
  async change_password(req: Request, res: Response) {
    const user_id = req.user!.id;
    const { current_password, new_password } = req.body;

    if (!current_password || !new_password) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Current and new passwords are required",
      });
    }

    const user = await db.user.findUnique({ where: { id: user_id } });
    if (!user) {
      return sendError({
        res,
        statusCode: StatusCodes.NOT_FOUND,
        message: "User not found",
      });
    }

    if (!user.hashed_password) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message:
          "This account uses Google sign-in and has no password to change.",
      });
    }

    const is_valid = await Bun.password.verify(
      current_password,
      user.hashed_password,
    );
    if (!is_valid) {
      return sendError({
        res,
        statusCode: StatusCodes.UNAUTHORIZED,
        message: "Current password is incorrect",
      });
    }

    if (current_password === new_password) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "New password must differ from current password",
      });
    }

    const hashed_password = await Bun.password.hash(new_password);

    await db.$transaction([
      db.user.update({ where: { id: user_id }, data: { hashed_password } }),
      db.session.deleteMany({ where: { user_id } }), // force re-login everywhere
    ]);

    return sendSuccess({
      res,
      statusCode: StatusCodes.OK,
      message: "Password changed successfully. Please log in again.",
    });
  }

  // POST /google/token  — mobile: client sends ID token from Google SDK
  async google_token(req: Request, res: Response) {
    const google_client = get_google_client();
    if (!google_client) {
      return sendError({
        res,
        statusCode: StatusCodes.SERVICE_UNAVAILABLE,
        message: "Google OAuth is not configured",
      });
    }

    const { id_token } = req.body;

    if (!id_token) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "id_token is required",
      });
    }

    let google_user: { sub: string; email: string; name?: string };
    try {
      const ticket = await google_client.verifyIdToken({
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

  // GET /google  — web: redirect to Google consent screen
  async google_redirect(_req: Request, res: Response) {
    const google_client = get_google_client();
    if (!google_client) {
      return sendError({
        res,
        statusCode: StatusCodes.SERVICE_UNAVAILABLE,
        message: "Google OAuth is not configured",
      });
    }

    const url = google_client.generateAuthUrl({
      access_type: "offline",
      scope: ["openid", "email", "profile"],
      redirect_uri: env.google!.redirect_uri,
    });
    res.redirect(url);
  }

  // GET /google/callback  — web: exchange code for tokens
  async google_callback(req: Request, res: Response) {
    const google_client = get_google_client();
    if (!google_client) {
      return sendError({
        res,
        statusCode: StatusCodes.SERVICE_UNAVAILABLE,
        message: "Google OAuth is not configured",
      });
    }

    const { code } = req.query as { code?: string };

    if (!code) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Missing authorization code",
      });
    }

    let google_user: { sub: string; email: string; name?: string };
    try {
      const { tokens } = await google_client.getToken({
        code,
        redirect_uri: env.google!.redirect_uri,
      });
      google_client.setCredentials(tokens);
      const ticket = await google_client.verifyIdToken({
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
    const existing_oauth = await db.oAuthAccount.findUnique({
      where: {
        provider_provider_user_id: {
          provider: "google",
          provider_user_id: google_user.sub,
        },
      },
      include: { user: true },
    });

    if (existing_oauth) {
      const user = existing_oauth.user;

      if (user.account_status === AccountStatus.SUSPENDED) {
        return sendError({
          res,
          statusCode: StatusCodes.FORBIDDEN,
          message: "Account is suspended. Please contact an admin",
        });
      }

      return this.#issue_tokens(res, user);
    }

    // No OAuth account — find or create the user by email
    let user = await db.user.findUnique({
      where: { email: google_user.email },
    });

    if (user) {
      if (user.account_status === AccountStatus.SUSPENDED) {
        return sendError({
          res,
          statusCode: StatusCodes.FORBIDDEN,
          message: "Account is suspended. Please contact an admin",
        });
      }
      // Link the Google account to the existing user
      await db.oAuthAccount.create({
        data: {
          user_id: user.id,
          provider: "google",
          provider_user_id: google_user.sub,
        },
      });
    } else {
      user = await db.user.create({
        data: {
          email: google_user.email,
          account_status: AccountStatus.ACTIVE,
          oauth_accounts: {
            create: { provider: "google", provider_user_id: google_user.sub },
          },
        },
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

    await db.session.create({
      data: { user_id: user.id, refresh_token, expires_at },
    });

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
