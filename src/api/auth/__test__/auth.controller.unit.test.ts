import { describe, it, expect, beforeEach, mock } from "bun:test";
import jwt from "jsonwebtoken";
import { env } from "../../../config/env";
import { AccountStatus } from "../../../models/enums";
import type { User } from "@prisma/client";
import { AuthController } from "../auth.controller";
import type { IAuthRepository, SessionWithUser, TokenRecord } from "../../../repositories/interfaces/IAuthRepository";
import type { IEmailSender } from "../../../interfaces/IEmailSender";

// ---------------------------------------------
// Mock helpers
// ---------------------------------------------

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id:             "user-1",
    email:          "test@example.com",
    hashed_password: "$argon2id$v=19$m=65536,t=2,p=1$test",
    role:           "USER",
    account_status: AccountStatus.ACTIVE,
    created_at:     new Date(),
    updated_at:     new Date(),
    ...overrides,
  } as User;
}

function makeSession(overrides: Partial<SessionWithUser> = {}): SessionWithUser {
  return {
    id:            "session-1",
    user_id:       "user-1",
    refresh_token: "valid-refresh-token",
    expires_at:    new Date(Date.now() + 86_400_000), // 1 day from now
    used_at:       null,
    user:          makeUser(),
    ...overrides,
  };
}

function makeToken(overrides: Partial<TokenRecord> = {}): TokenRecord {
  return {
    id:         "token-1",
    user_id:    "user-1",
    expires_at: new Date(Date.now() + 3_600_000), // 1 hour
    used_at:    null,
    ...overrides,
  };
}

function makeMockRepo(): IAuthRepository {
  return {
    findUserByEmail:      mock(async () => null),
    findUserById:         mock(async () => null),
    createUser:           mock(async () => makeUser()),
    createUserWithOAuth:  mock(async () => makeUser()),
    updatePassword:       mock(async () => undefined),
    updateStatus:         mock(async () => undefined),
    createSession:        mock(async () => undefined),
    findSessionWithUser:  mock(async () => null),
    markSessionUsed:      mock(async () => ({ count: 1 })),
    deleteSessionsByToken: mock(async () => undefined),
    deleteSessionsByUser:  mock(async () => undefined),
    createToken:          mock(async () => undefined),
    findRecentToken:      mock(async () => null),
    findToken:            mock(async () => null),
    deleteTokensByType:   mock(async () => undefined),
    markTokenUsed:        mock(async () => undefined),
    resetPassword:        mock(async () => undefined),
    verifyEmail:          mock(async () => undefined),
    changePassword:       mock(async () => undefined),
    findOAuthAccount:     mock(async () => null),
    linkOAuthAccount:     mock(async () => undefined),
  };
}

const mockEmail: IEmailSender = mock(async () => undefined);
const mockGetTokenVersion = mock(async (_id: string) => 0);

function makeReq(body: Record<string, any> = {}, user?: { id: string }) {
  return { body, params: {}, user } as any;
}

function makeRes() {
  const res: any = {};
  res.status = mock(() => res);
  res.json   = mock(() => res);
  res.cookie = mock(() => res);
  return res;
}

function getResponseStatus(res: any): number {
  return (res.status as ReturnType<typeof mock>).mock.calls[0]?.[0];
}

function getResponseBody(res: any): any {
  return (res.json as ReturnType<typeof mock>).mock.calls[0]?.[0];
}

// ---------------------------------------------
// login
// ---------------------------------------------

describe("AuthController.login", () => {
  it("returns 401 when user does not exist", async () => {
    const repo = makeMockRepo();
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const req = makeReq({ email: "no@one.com", password: "pass" });
    const res = makeRes();
    await ctrl.login(req, res);
    expect(getResponseStatus(res)).toBe(401);
  });

  it("returns 403 when account is SUSPENDED", async () => {
    const repo = makeMockRepo();
    (repo.findUserByEmail as ReturnType<typeof mock>).mockImplementation(async () =>
      makeUser({ account_status: AccountStatus.SUSPENDED }),
    );
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.login(makeReq({ email: "a@b.com", password: "x" }), res);
    expect(getResponseStatus(res)).toBe(403);
  });

  it("returns 403 when account is PENDING_VERIFICATION", async () => {
    const repo = makeMockRepo();
    (repo.findUserByEmail as ReturnType<typeof mock>).mockImplementation(async () =>
      makeUser({ account_status: AccountStatus.PENDING_VERIFICATION }),
    );
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.login(makeReq({ email: "a@b.com", password: "x" }), res);
    expect(getResponseStatus(res)).toBe(403);
  });

  it("returns 400 for OAuth-only account (no hashed_password)", async () => {
    const repo = makeMockRepo();
    (repo.findUserByEmail as ReturnType<typeof mock>).mockImplementation(async () =>
      makeUser({ hashed_password: null }),
    );
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.login(makeReq({ email: "a@b.com", password: "x" }), res);
    expect(getResponseStatus(res)).toBe(400);
  });

  it("returns 401 on wrong password", async () => {
    // Hash a known password and test with a different one
    const hashed = await Bun.password.hash("correct-password");
    const repo = makeMockRepo();
    (repo.findUserByEmail as ReturnType<typeof mock>).mockImplementation(async () =>
      makeUser({ hashed_password: hashed }),
    );
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.login(makeReq({ email: "a@b.com", password: "wrong-password" }), res);
    expect(getResponseStatus(res)).toBe(401);
  });

  it("returns 200 and calls createSession on valid credentials", async () => {
    const hashed = await Bun.password.hash("my-password");
    const repo = makeMockRepo();
    (repo.findUserByEmail as ReturnType<typeof mock>).mockImplementation(async () =>
      makeUser({ hashed_password: hashed }),
    );
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.login(makeReq({ email: "a@b.com", password: "my-password" }), res);
    expect(getResponseStatus(res)).toBe(200);
    expect(repo.createSession).toHaveBeenCalledTimes(1);
    const body = getResponseBody(res);
    expect(body?.data).toHaveProperty("access_token");
  });
});

// ---------------------------------------------
// register
// ---------------------------------------------

describe("AuthController.register", () => {
  it("returns 409 when email is already in use", async () => {
    const repo = makeMockRepo();
    (repo.findUserByEmail as ReturnType<typeof mock>).mockImplementation(async () => makeUser());
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.register(makeReq({ email: "a@b.com", password: "x" }), res);
    expect(getResponseStatus(res)).toBe(409);
  });

  it("creates a user and verification token on success", async () => {
    const repo = makeMockRepo();
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.register(makeReq({ email: "new@user.com", password: "pass123" }), res);
    expect(repo.createUser).toHaveBeenCalledTimes(1);
    expect(repo.createToken).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      "EMAIL_VERIFICATION",
      expect.any(Date),
    );
    expect(getResponseStatus(res)).toBe(201);
  });

  it("does NOT send email outside production mode", async () => {
    const emailMock: IEmailSender = mock(async () => undefined);
    const repo = makeMockRepo();
    const ctrl = new AuthController(repo, emailMock, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.register(makeReq({ email: "new@user.com", password: "pass123" }), res);
    // ENV_TYPE is development/testing — email only sent in production
    expect(emailMock).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------
// refresh
// ---------------------------------------------

describe("AuthController.refresh", () => {
  it("returns 401 when session does not exist", async () => {
    const repo = makeMockRepo();
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.refresh(makeReq({ refresh_token: "bad-token" }), res);
    expect(getResponseStatus(res)).toBe(401);
  });

  it("returns 401 when session is expired", async () => {
    const repo = makeMockRepo();
    (repo.findSessionWithUser as ReturnType<typeof mock>).mockImplementation(async () =>
      makeSession({ expires_at: new Date(Date.now() - 1000) }),
    );
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.refresh(makeReq({ refresh_token: "old-token" }), res);
    expect(getResponseStatus(res)).toBe(401);
  });

  it("returns 403 when account is not ACTIVE", async () => {
    const repo = makeMockRepo();
    (repo.findSessionWithUser as ReturnType<typeof mock>).mockImplementation(async () =>
      makeSession({ user: makeUser({ account_status: AccountStatus.SUSPENDED }) }),
    );
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.refresh(makeReq({ refresh_token: "ok" }), res);
    expect(getResponseStatus(res)).toBe(403);
  });

  it("returns 401 and invalidates all sessions when token reuse is detected (used_at set)", async () => {
    const repo = makeMockRepo();
    (repo.findSessionWithUser as ReturnType<typeof mock>).mockImplementation(async () =>
      makeSession({ used_at: new Date() }),
    );
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.refresh(makeReq({ refresh_token: "reused" }), res);
    expect(getResponseStatus(res)).toBe(401);
    expect(repo.deleteSessionsByUser).toHaveBeenCalledTimes(1);
  });

  it("returns 401 and invalidates all sessions on race-condition reuse (markSessionUsed returns 0)", async () => {
    const repo = makeMockRepo();
    (repo.findSessionWithUser as ReturnType<typeof mock>).mockImplementation(async () =>
      makeSession({ used_at: null }),
    );
    (repo.markSessionUsed as ReturnType<typeof mock>).mockImplementation(async () => ({ count: 0 }));
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.refresh(makeReq({ refresh_token: "race" }), res);
    expect(getResponseStatus(res)).toBe(401);
    expect(repo.deleteSessionsByUser).toHaveBeenCalledTimes(1);
  });

  it("issues new tokens on valid refresh", async () => {
    const repo = makeMockRepo();
    (repo.findSessionWithUser as ReturnType<typeof mock>).mockImplementation(async () =>
      makeSession({ used_at: null }),
    );
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.refresh(makeReq({ refresh_token: "valid" }), res);
    expect(getResponseStatus(res)).toBe(200);
    expect(repo.createSession).toHaveBeenCalledTimes(1);
    const body = getResponseBody(res);
    expect(body?.data).toHaveProperty("access_token");
    expect(body?.data).toHaveProperty("refresh_token");
  });
});

// ---------------------------------------------
// logout
// ---------------------------------------------

describe("AuthController.logout", () => {
  it("calls deleteSessionsByToken with the provided token", async () => {
    const repo = makeMockRepo();
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.logout(makeReq({ refresh_token: "my-token" }), res);
    expect(repo.deleteSessionsByToken).toHaveBeenCalledWith("my-token");
    expect(getResponseStatus(res)).toBe(200);
  });
});

// ---------------------------------------------
// forgot_password
// ---------------------------------------------

describe("AuthController.forgot_password", () => {
  it("returns 200 silently when user does not exist (no error leak)", async () => {
    const repo = makeMockRepo(); // findUserByEmail returns null by default
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.forgot_password(makeReq({ email: "ghost@none.com" }), res);
    expect(getResponseStatus(res)).toBe(200);
    expect(repo.createToken).not.toHaveBeenCalled();
  });

  it("returns 200 silently when a recent token already exists (rate limit)", async () => {
    const repo = makeMockRepo();
    (repo.findUserByEmail as ReturnType<typeof mock>).mockImplementation(async () => makeUser());
    (repo.findRecentToken as ReturnType<typeof mock>).mockImplementation(async () => ({ id: "t-1" }));
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.forgot_password(makeReq({ email: "a@b.com" }), res);
    expect(getResponseStatus(res)).toBe(200);
    expect(repo.createToken).not.toHaveBeenCalled();
  });

  it("creates a reset token when no recent token exists", async () => {
    const repo = makeMockRepo();
    (repo.findUserByEmail as ReturnType<typeof mock>).mockImplementation(async () => makeUser());
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.forgot_password(makeReq({ email: "a@b.com" }), res);
    expect(repo.createToken).toHaveBeenCalledWith(
      "user-1",
      expect.any(String),
      "PASSWORD_RESET",
      expect.any(Date),
    );
    expect(getResponseStatus(res)).toBe(200);
  });
});

// ---------------------------------------------
// reset_password
// ---------------------------------------------

describe("AuthController.reset_password", () => {
  it("returns 400 when token record does not exist", async () => {
    const repo = makeMockRepo();
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.reset_password(makeReq({ token: "bad", new_password: "newpass" }), res);
    expect(getResponseStatus(res)).toBe(400);
  });

  it("returns 400 when token is expired", async () => {
    const repo = makeMockRepo();
    (repo.findToken as ReturnType<typeof mock>).mockImplementation(async () =>
      makeToken({ expires_at: new Date(Date.now() - 1000) }),
    );
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.reset_password(makeReq({ token: "expired", new_password: "newpass" }), res);
    expect(getResponseStatus(res)).toBe(400);
  });

  it("returns 400 when token was already used", async () => {
    const repo = makeMockRepo();
    (repo.findToken as ReturnType<typeof mock>).mockImplementation(async () =>
      makeToken({ used_at: new Date() }),
    );
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.reset_password(makeReq({ token: "used", new_password: "newpass" }), res);
    expect(getResponseStatus(res)).toBe(400);
  });

  it("calls resetPassword on success", async () => {
    const repo = makeMockRepo();
    (repo.findToken as ReturnType<typeof mock>).mockImplementation(async () => makeToken());
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.reset_password(makeReq({ token: "valid", new_password: "newpass" }), res);
    expect(repo.resetPassword).toHaveBeenCalledWith(
      "token-1",
      "user-1",
      expect.any(String), // hashed password
    );
    expect(getResponseStatus(res)).toBe(200);
  });
});

// ---------------------------------------------
// verify_email
// ---------------------------------------------

describe("AuthController.verify_email", () => {
  it("returns 400 when token does not exist", async () => {
    const repo = makeMockRepo();
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.verify_email(makeReq({ token: "bad" }), res);
    expect(getResponseStatus(res)).toBe(400);
  });

  it("returns 400 when token is expired", async () => {
    const repo = makeMockRepo();
    (repo.findToken as ReturnType<typeof mock>).mockImplementation(async () =>
      makeToken({ expires_at: new Date(Date.now() - 1000) }),
    );
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.verify_email(makeReq({ token: "expired" }), res);
    expect(getResponseStatus(res)).toBe(400);
  });

  it("returns 400 when token was already used", async () => {
    const repo = makeMockRepo();
    (repo.findToken as ReturnType<typeof mock>).mockImplementation(async () =>
      makeToken({ used_at: new Date() }),
    );
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.verify_email(makeReq({ token: "used" }), res);
    expect(getResponseStatus(res)).toBe(400);
  });

  it("calls verifyEmail on success", async () => {
    const repo = makeMockRepo();
    (repo.findToken as ReturnType<typeof mock>).mockImplementation(async () => makeToken());
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.verify_email(makeReq({ token: "good" }), res);
    expect(repo.verifyEmail).toHaveBeenCalledWith("token-1", "user-1");
    expect(getResponseStatus(res)).toBe(200);
  });
});

// ---------------------------------------------
// change_password
// ---------------------------------------------

describe("AuthController.change_password", () => {
  it("returns 404 when user does not exist", async () => {
    const repo = makeMockRepo();
    // findUserById returns null by default
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.change_password(
      makeReq({ current_password: "old", new_password: "new" }, { id: "user-1" }),
      res,
    );
    expect(getResponseStatus(res)).toBe(404);
  });

  it("returns 400 for OAuth-only account (no hashed_password)", async () => {
    const repo = makeMockRepo();
    (repo.findUserById as ReturnType<typeof mock>).mockImplementation(async () =>
      makeUser({ hashed_password: null }),
    );
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.change_password(
      makeReq({ current_password: "old", new_password: "new" }, { id: "user-1" }),
      res,
    );
    expect(getResponseStatus(res)).toBe(400);
  });

  it("returns 401 when current password is incorrect", async () => {
    const hashed = await Bun.password.hash("correct-pw");
    const repo = makeMockRepo();
    (repo.findUserById as ReturnType<typeof mock>).mockImplementation(async () =>
      makeUser({ hashed_password: hashed }),
    );
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.change_password(
      makeReq({ current_password: "wrong-pw", new_password: "new" }, { id: "user-1" }),
      res,
    );
    expect(getResponseStatus(res)).toBe(401);
  });

  it("calls changePassword on success", async () => {
    const hashed = await Bun.password.hash("old-password");
    const repo = makeMockRepo();
    (repo.findUserById as ReturnType<typeof mock>).mockImplementation(async () =>
      makeUser({ hashed_password: hashed }),
    );
    const ctrl = new AuthController(repo, mockEmail, null, mockGetTokenVersion);
    const res = makeRes();
    await ctrl.change_password(
      makeReq({ current_password: "old-password", new_password: "new-pw" }, { id: "user-1" }),
      res,
    );
    expect(repo.changePassword).toHaveBeenCalledWith("user-1", expect.any(String));
    expect(getResponseStatus(res)).toBe(200);
  });
});

// ---------------------------------------------
// Token versioning
// ---------------------------------------------

describe("AuthController — token versioning", () => {
  it("login embeds the version returned by getTokenVersion into the JWT", async () => {
    const hashed = await Bun.password.hash("pw");
    const repo = makeMockRepo();
    (repo.findUserByEmail as ReturnType<typeof mock>).mockImplementation(async () =>
      makeUser({ id: "u42", hashed_password: hashed }),
    );
    const getVersion = mock(async () => 7);
    const ctrl = new AuthController(repo, mockEmail, null, getVersion);
    const res = makeRes();

    await ctrl.login(makeReq({ email: "a@b.com", password: "pw" }), res);

    expect(getVersion).toHaveBeenCalledWith("u42");
    const { access_token } = getResponseBody(res).data;
    const decoded = jwt.verify(access_token, env.auth.jwt_secret) as any;
    expect(decoded.token_version).toBe(7);
  });

  it("refresh embeds the version returned by getTokenVersion into the JWT", async () => {
    const repo = makeMockRepo();
    (repo.findSessionWithUser as ReturnType<typeof mock>).mockImplementation(async () =>
      makeSession({ user: makeUser({ id: "u99" }) }),
    );
    const getVersion = mock(async () => 3);
    const ctrl = new AuthController(repo, mockEmail, null, getVersion);
    const res = makeRes();

    await ctrl.refresh(makeReq({ refresh_token: "valid-refresh-token" }), res);

    expect(getVersion).toHaveBeenCalledWith("u99");
    const { access_token } = getResponseBody(res).data;
    const decoded = jwt.verify(access_token, env.auth.jwt_secret) as any;
    expect(decoded.token_version).toBe(3);
  });

  it("login does not call getTokenVersion when credentials are invalid", async () => {
    const repo = makeMockRepo();
    const getVersion = mock(async () => 0);
    const ctrl = new AuthController(repo, mockEmail, null, getVersion);
    const res = makeRes();

    await ctrl.login(makeReq({ email: "no@one.com", password: "pw" }), res);

    expect(getResponseStatus(res)).toBe(401);
    expect(getVersion).not.toHaveBeenCalled();
  });
});
