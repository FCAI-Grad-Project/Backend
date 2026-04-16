import { describe, it, expect, beforeEach } from "bun:test";
import request from "supertest";
import { StatusCodes } from "http-status-codes";
import { app } from "../../../app";

describe("Authentication Flow", () => {
  const credentials = { email: "user@app.com", password: "User@123456" };

  describe("POST /login", () => {
    it("should return tokens and user data on valid credentials", async () => {
      const { status, body } = await request(app)
        .post("/api/auth/login")
        .send(credentials);

      expect(status).toBe(StatusCodes.OK);
      expect(body.success).toBeTrue();
      expect(body.data.access_token).toBeString();
      expect(body.data.refresh_token).toBeString();
    });

    it("should fail with invalid credentials", async () => {
      const { status } = await request(app)
        .post("/api/auth/login")
        .send({ ...credentials, password: "wrong-password" });

      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });
  });

  describe("POST /logout", () => {
    let refreshToken: any;

    // Arrange: Get a fresh token before logout tests
    beforeEach(async () => {
      const res = await request(app).post("/api/auth/login").send(credentials);
      refreshToken = res.body.data.refresh_token;
    });

    it("should invalidate the refresh token successfully", async () => {
      // Act: Logout
      const logoutRes = await request(app)
        .post("/api/auth/logout")
        .send({ refresh_token: refreshToken });

      expect(logoutRes.status).toBe(StatusCodes.OK);
      expect(logoutRes.body.message).toMatch(/successfully/i);

      // Assert: Verify token no longer works
      const refreshRes = await request(app)
        .post("/api/auth/refresh")
        .send({ refresh_token: refreshToken });

      expect(refreshRes.status).toBe(StatusCodes.UNAUTHORIZED);
    });
  });
});
