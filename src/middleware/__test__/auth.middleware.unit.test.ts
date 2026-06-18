import { describe, it, expect, mock } from "bun:test";
import jwt from "jsonwebtoken";
import { create_auth_middleware, create_optional_auth_middleware } from "../auth.middleware";
import { env } from "../../config/env";

// --- Helpers ---------------------------------------------------------------

function makeToken(payload: object, secret = env.auth.jwt_secret, expiresIn = "1d") {
  return jwt.sign(payload, secret, { expiresIn } as any);
}

function makeReq(token?: string): any {
  return {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  };
}

function makeRes(): any {
  const res: any = {};
  res.status = mock(() => res);
  res.json   = mock(() => res);
  return res;
}

function status(res: any): number {
  return (res.status as ReturnType<typeof mock>).mock.calls[0]?.[0];
}

function body(res: any): any {
  return (res.json as ReturnType<typeof mock>).mock.calls[0]?.[0];
}

// --- auth_middleware --------------------------------------------------------

describe("auth_middleware", () => {
  it("passes with a valid token whose version matches", async () => {
    const getVersion = mock(async () => 2);
    const middleware = create_auth_middleware(getVersion);
    const token = makeToken({ id: "u1", email: "a@b.com", role: "USER", token_version: 2 });
    const req = makeReq(token);
    const res = makeRes();
    const next = mock(() => {});

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toMatchObject({ id: "u1", token_version: 2 });
  });

  it("returns 401 when token version is stale", async () => {
    const getVersion = mock(async () => 3); // current is 3, token has 2
    const middleware = create_auth_middleware(getVersion);
    const token = makeToken({ id: "u1", email: "a@b.com", role: "USER", token_version: 2 });
    const req = makeReq(token);
    const res = makeRes();
    const next = mock(() => {});

    await middleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(status(res)).toBe(401);
    expect(body(res).message).toBe("Token has been invalidated");
  });

  it("returns 401 when token has no version field (pre-versioning token)", async () => {
    const getVersion = mock(async () => 0); // default version is 0
    const middleware = create_auth_middleware(getVersion);
    // Old token without token_version — decoded.token_version will be undefined
    const token = makeToken({ id: "u1", email: "a@b.com", role: "USER" });
    const req = makeReq(token);
    const res = makeRes();
    const next = mock(() => {});

    await middleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(status(res)).toBe(401);
    expect(body(res).message).toBe("Token has been invalidated");
  });

  it("returns 401 when no token is provided", async () => {
    const middleware = create_auth_middleware(mock(async () => 0));
    const req = makeReq();
    const res = makeRes();
    const next = mock(() => {});

    await middleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(status(res)).toBe(401);
    expect(body(res).message).toBe("No token provided");
  });

  it("returns 401 when JWT signature is invalid", async () => {
    const middleware = create_auth_middleware(mock(async () => 0));
    const token = makeToken({ id: "u1", email: "a@b.com", role: "USER", token_version: 0 }, "wrong-secret-that-is-long-enough-32chars");
    const req = makeReq(token);
    const res = makeRes();
    const next = mock(() => {});

    await middleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(status(res)).toBe(401);
    expect(body(res).message).toBe("Invalid or expired token");
  });
});

// --- optional_auth_middleware -----------------------------------------------

describe("optional_auth_middleware", () => {
  it("sets req.user when token is valid and version matches", async () => {
    const getVersion = mock(async () => 1);
    const middleware = create_optional_auth_middleware(getVersion);
    const token = makeToken({ id: "u1", email: "a@b.com", role: "USER", token_version: 1 });
    const req = makeReq(token);
    const res = makeRes();
    const next = mock(() => {});

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toMatchObject({ id: "u1" });
  });

  it("leaves req.user undefined when version is stale (no error)", async () => {
    const getVersion = mock(async () => 5);
    const middleware = create_optional_auth_middleware(getVersion);
    const token = makeToken({ id: "u1", email: "a@b.com", role: "USER", token_version: 4 });
    const req = makeReq(token);
    const res = makeRes();
    const next = mock(() => {});

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toBeUndefined();
    expect(res.status).not.toHaveBeenCalled(); // no error response
  });

  it("calls next with no user when no token is present", async () => {
    const middleware = create_optional_auth_middleware(mock(async () => 0));
    const req = makeReq();
    const res = makeRes();
    const next = mock(() => {});

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.user).toBeUndefined();
  });
});
