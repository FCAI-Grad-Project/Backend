import { z } from "zod";
import { registry } from "../setup";
import { successResponse, errorResponse } from "../components/responses";
import { authTokensExample, accessTokenExample } from "../components/examples";
import {
  LoginRequest,
  RegisterRequest,
  RefreshTokenRequest,
  LogoutRequest,
  ForgotPasswordRequest,
  ResetPasswordRequest,
  RequestEmailVerifyRequest,
  VerifyEmailRequest,
  ChangePasswordRequest,
  GoogleTokenRequest,
} from "../components/schemas";

const authTag = ["Auth"];
const bearer = [{ bearerAuth: [] }];

const body = (schema: z.ZodType) => ({
  body: { content: { "application/json": { schema } } },
});

registry.registerPath({
  method: "post",
  path: "/api/auth/login",
  tags: authTag,
  summary: "Login with email and password",
  request: body(LoginRequest),
  responses: {
    200: successResponse("Access & refresh tokens returned", authTokensExample),
    400: errorResponse("Validation error"),
    401: errorResponse("Invalid credentials"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/auth/register",
  tags: authTag,
  summary: "Create a new account",
  request: body(RegisterRequest),
  responses: {
    201: successResponse(
      "Account created — verification email sent",
      { id: "clh7x9a2k0000xyz1abcd2efg", email: "jane@example.com" },
      201,
    ),
    400: errorResponse("Validation error or email already in use"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/auth/refresh",
  tags: authTag,
  summary: "Refresh access token",
  request: body(RefreshTokenRequest),
  responses: {
    200: successResponse("New access token returned", accessTokenExample),
    401: errorResponse("Invalid or expired refresh token"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/auth/logout",
  tags: authTag,
  summary: "Invalidate refresh token",
  request: body(LogoutRequest),
  responses: {
    200: successResponse("Logged out", null),
    400: errorResponse("Validation error"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/auth/forgot-password",
  tags: authTag,
  summary: "Send password reset email",
  request: body(ForgotPasswordRequest),
  responses: {
    200: successResponse("Reset email sent if account exists", null),
    400: errorResponse("Validation error"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/auth/reset-password",
  tags: authTag,
  summary: "Reset password using token from email",
  request: body(ResetPasswordRequest),
  responses: {
    200: successResponse("Password updated", null),
    400: errorResponse("Invalid or expired token"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/auth/req-email-verification",
  tags: authTag,
  summary: "Re-send email verification link",
  request: body(RequestEmailVerifyRequest),
  responses: {
    200: successResponse("Verification email sent", null),
    400: errorResponse("Validation error"),
    429: errorResponse("Rate limited — cooldown period active"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/auth/verify-email",
  tags: authTag,
  summary: "Verify email address with token",
  request: body(VerifyEmailRequest),
  responses: {
    200: successResponse("Email verified", null),
    400: errorResponse("Invalid or expired token"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/auth/change-password",
  tags: authTag,
  summary: "Change password (authenticated)",
  security: bearer,
  request: body(ChangePasswordRequest),
  responses: {
    200: successResponse("Password changed", null),
    400: errorResponse("Validation error or wrong current password"),
    401: errorResponse("Not authenticated"),
  },
});

registry.registerPath({
  method: "post",
  path: "/api/auth/google/token",
  tags: authTag,
  summary: "Sign in with Google ID token",
  request: body(GoogleTokenRequest),
  responses: {
    200: successResponse("Authenticated — tokens returned", authTokensExample),
    400: errorResponse("Invalid Google ID token"),
  },
});

registry.registerPath({
  method: "get",
  path: "/api/auth/google",
  tags: authTag,
  summary: "Redirect to Google OAuth consent screen",
  responses: {
    302: { description: "Redirect to Google" },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/auth/google/callback",
  tags: authTag,
  summary: "Google OAuth callback — handled by server",
  responses: {
    200: successResponse("Authenticated", authTokensExample),
    400: errorResponse("OAuth error"),
  },
});
