import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import request from "supertest";
import { StatusCodes } from "http-status-codes";
import { AccountStatus } from "../../../models/enums";
import { app } from "../../../app";
import { db } from "../../../lib/db";

const BASE = "/api/auth";
const ACTIVE_USER = { email: "user@app.com", password: "User@123456" };

async function login(credentials = ACTIVE_USER) {
  const { body } = await request(app).post(`${BASE}/login`).send(credentials);
  return body.data as { access_token: string; refresh_token: string };
}

// ─── Login ───────────────────────────────────────────────────────────────────

describe("POST /login", () => {
  it("200: returns tokens and user on valid credentials", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/login`)
      .send(ACTIVE_USER);

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.data.access_token).toBeString();
    expect(body.data.refresh_token).toBeString();
    expect(body.data.user.email).toBe(ACTIVE_USER.email);
  });

  it("401: wrong password", async () => {
    const { status } = await request(app)
      .post(`${BASE}/login`)
      .send({ ...ACTIVE_USER, password: "wrong-password" });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("401: non-existent email", async () => {
    const { status } = await request(app)
      .post(`${BASE}/login`)
      .send({ email: "nobody@example.com", password: "Test@123456" });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("400: missing email", async () => {
    const { status } = await request(app)
      .post(`${BASE}/login`)
      .send({ password: ACTIVE_USER.password });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: missing password", async () => {
    const { status } = await request(app)
      .post(`${BASE}/login`)
      .send({ email: ACTIVE_USER.email });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  describe("forbidden account statuses", () => {
    const suspended_email = `suspended-${Date.now()}@test.com`;
    const pending_email = `pending-${Date.now()}@test.com`;
    const password = "Test@123456";

    beforeAll(async () => {
      const hashed = await Bun.password.hash(password);
      await db.user.create({
        data: {
          email: suspended_email,
          hashed_password: hashed,
          account_status: AccountStatus.SUSPENDED,
        },
      });
      await db.user.create({
        data: {
          email: pending_email,
          hashed_password: hashed,
          account_status: AccountStatus.PENDING_VERIFICATION,
        },
      });
    });

    afterAll(async () => {
      await db.user.deleteMany({
        where: { email: { in: [suspended_email, pending_email] } },
      });
    });

    it("403: suspended account", async () => {
      const { status, body } = await request(app)
        .post(`${BASE}/login`)
        .send({ email: suspended_email, password });

      expect(status).toBe(StatusCodes.FORBIDDEN);
      expect(body.message).toMatch(/suspended/i);
    });

    it("403: pending verification account", async () => {
      const { status, body } = await request(app)
        .post(`${BASE}/login`)
        .send({ email: pending_email, password });

      expect(status).toBe(StatusCodes.FORBIDDEN);
      expect(body.message).toMatch(/verify/i);
    });
  });
});

// ─── Register ────────────────────────────────────────────────────────────────

describe("POST /register", () => {
  const test_email = `register-${Date.now()}@test.com`;

  afterAll(async () => {
    await db.user.deleteMany({ where: { email: test_email } });
  });

  it("201: registers a new user with PENDING_VERIFICATION status", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/register`)
      .send({ email: test_email, password: "Test@123456" });

    expect(status).toBe(StatusCodes.CREATED);
    expect(body.success).toBeTrue();
    expect(body.data.user.email).toBe(test_email);
  });

  it("409: duplicate email", async () => {
    const { status } = await request(app)
      .post(`${BASE}/register`)
      .send({ email: test_email, password: "Test@123456" });

    expect(status).toBe(StatusCodes.CONFLICT);
  });

  it("400: missing email", async () => {
    const { status } = await request(app)
      .post(`${BASE}/register`)
      .send({ password: "Test@123456" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: missing password", async () => {
    const { status } = await request(app)
      .post(`${BASE}/register`)
      .send({ email: "other@test.com" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });
});

// ─── Email Verification ───────────────────────────────────────────────────────

describe("POST /req-email-verification + /verify-email", () => {
  const test_email = `verify-${Date.now()}@test.com`;

  beforeAll(async () => {
    await request(app)
      .post(`${BASE}/register`)
      .send({ email: test_email, password: "Test@123456" });
  });

  afterAll(async () => {
    await db.user.deleteMany({ where: { email: test_email } });
  });

  it("200: req-email-verification always responds OK", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/req-email-verification`)
      .send({ email: test_email });

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
  });

  it("400: verify-email rejects missing token", async () => {
    const { status } = await request(app).post(`${BASE}/verify-email`).send({});

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: verify-email rejects invalid token", async () => {
    const { status } = await request(app)
      .post(`${BASE}/verify-email`)
      .send({ token: "invalid-token" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("200: verify-email activates the account", async () => {
    const user = await db.user.findUnique({ where: { email: test_email } });
    const record = await db.token.findFirst({
      where: { user_id: user!.id, type: "EMAIL_VERIFICATION" },
    });

    const { status, body } = await request(app)
      .post(`${BASE}/verify-email`)
      .send({ token: record!.token });

    expect(status).toBe(StatusCodes.OK);
    expect(body.message).toMatch(/verified/i);
  });

  it("400: verify-email rejects an already-used token", async () => {
    const user = await db.user.findUnique({ where: { email: test_email } });
    const record = await db.token.findFirst({
      where: { user_id: user!.id, type: "EMAIL_VERIFICATION" },
    });

    const { status } = await request(app)
      .post(`${BASE}/verify-email`)
      .send({ token: record!.token });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });
});

// ─── Refresh ──────────────────────────────────────────────────────────────────

describe("POST /refresh", () => {
  it("200: returns a new token pair for a valid refresh token", async () => {
    const { refresh_token } = await login();

    const { status, body } = await request(app)
      .post(`${BASE}/refresh`)
      .send({ refresh_token });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.access_token).toBeString();
    expect(body.data.refresh_token).toBeString();
    expect(body.data.refresh_token).not.toBe(refresh_token);
  });

  it("400: missing refresh token", async () => {
    const { status } = await request(app).post(`${BASE}/refresh`).send({});

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: invalid refresh token", async () => {
    const { status } = await request(app)
      .post(`${BASE}/refresh`)
      .send({ refresh_token: "invalid-token" });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("401: reuse detection invalidates all sessions", async () => {
    const { refresh_token } = await login();

    // First use rotates the token
    await request(app).post(`${BASE}/refresh`).send({ refresh_token });

    // Replaying the original triggers reuse detection
    const { status } = await request(app)
      .post(`${BASE}/refresh`)
      .send({ refresh_token });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// ─── Logout ───────────────────────────────────────────────────────────────────

describe("POST /logout", () => {
  it("200: invalidates the refresh token", async () => {
    const { refresh_token } = await login();

    const { status, body } = await request(app)
      .post(`${BASE}/logout`)
      .send({ refresh_token });

    expect(status).toBe(StatusCodes.OK);
    expect(body.message).toMatch(/successfully/i);

    // Token should no longer be usable
    const { status: refresh_status } = await request(app)
      .post(`${BASE}/refresh`)
      .send({ refresh_token });

    expect(refresh_status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("400: missing refresh token", async () => {
    const { status } = await request(app).post(`${BASE}/logout`).send({});

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });
});

// ─── Forgot + Reset Password ─────────────────────────────────────────────────

describe("POST /forgot-password + /reset-password", () => {
  const test_email = `reset-${Date.now()}@test.com`;
  const original_password = "Original@123456";
  const new_password = "NewPassword@123456";

  beforeAll(async () => {
    const hashed = await Bun.password.hash(original_password);
    await db.user.create({
      data: {
        email: test_email,
        hashed_password: hashed,
        account_status: AccountStatus.ACTIVE,
      },
    });
  });

  afterAll(async () => {
    await db.user.deleteMany({ where: { email: test_email } });
  });

  it("400: forgot-password missing email", async () => {
    const { status } = await request(app)
      .post(`${BASE}/forgot-password`)
      .send({});

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("200: forgot-password always responds OK for non-existent email", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/forgot-password`)
      .send({ email: "nobody@example.com" });

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
  });

  it("200: forgot-password responds OK for existing email", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/forgot-password`)
      .send({ email: test_email });

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
  });

  it("400: reset-password with missing fields", async () => {
    const { status } = await request(app)
      .post(`${BASE}/reset-password`)
      .send({ token: "something" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: reset-password with invalid token", async () => {
    const { status } = await request(app)
      .post(`${BASE}/reset-password`)
      .send({ token: "invalid-token", new_password });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("200: reset-password with valid token", async () => {
    const user = await db.user.findUnique({ where: { email: test_email } });
    const record = await db.token.findFirst({
      where: { user_id: user!.id, type: "PASSWORD_RESET" },
    });

    const { status, body } = await request(app)
      .post(`${BASE}/reset-password`)
      .send({ token: record!.token, new_password });

    expect(status).toBe(StatusCodes.OK);
    expect(body.message).toMatch(/reset/i);
  });

  it("200: can login with new password after reset", async () => {
    const { status } = await request(app)
      .post(`${BASE}/login`)
      .send({ email: test_email, password: new_password });

    expect(status).toBe(StatusCodes.OK);
  });

  it("400: reset-password rejects already-used token", async () => {
    const user = await db.user.findUnique({ where: { email: test_email } });
    const record = await db.token.findFirst({
      where: { user_id: user!.id, type: "PASSWORD_RESET" },
    });

    const { status } = await request(app)
      .post(`${BASE}/reset-password`)
      .send({ token: record!.token, new_password: "Another@123456" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });
});

// ─── Change Password ──────────────────────────────────────────────────────────

describe("POST /change-password", () => {
  const test_email = `change-pw-${Date.now()}@test.com`;
  const original_password = "Original@123456";

  beforeAll(async () => {
    const hashed = await Bun.password.hash(original_password);
    await db.user.create({
      data: {
        email: test_email,
        hashed_password: hashed,
        account_status: AccountStatus.ACTIVE,
      },
    });
  });

  afterAll(async () => {
    await db.user.deleteMany({ where: { email: test_email } });
  });

  it("401: no auth token", async () => {
    const { status } = await request(app)
      .post(`${BASE}/change-password`)
      .send({
        current_password: original_password,
        new_password: "New@123456",
      });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("400: missing new_password", async () => {
    const { access_token } = await login({
      email: test_email,
      password: original_password,
    });

    const { status } = await request(app)
      .post(`${BASE}/change-password`)
      .set("Authorization", `Bearer ${access_token}`)
      .send({ current_password: original_password });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: wrong current password", async () => {
    const { access_token } = await login({
      email: test_email,
      password: original_password,
    });

    const { status } = await request(app)
      .post(`${BASE}/change-password`)
      .set("Authorization", `Bearer ${access_token}`)
      .send({ current_password: "wrong-password", new_password: "New@123456" });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("400: new password same as current", async () => {
    const { access_token } = await login({
      email: test_email,
      password: original_password,
    });

    const { status } = await request(app)
      .post(`${BASE}/change-password`)
      .set("Authorization", `Bearer ${access_token}`)
      .send({
        current_password: original_password,
        new_password: original_password,
      });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("200: changes password successfully", async () => {
    const { access_token } = await login({
      email: test_email,
      password: original_password,
    });

    const { status, body } = await request(app)
      .post(`${BASE}/change-password`)
      .set("Authorization", `Bearer ${access_token}`)
      .send({
        current_password: original_password,
        new_password: "Changed@123456",
      });

    expect(status).toBe(StatusCodes.OK);
    expect(body.message).toMatch(/changed/i);
  });
});
