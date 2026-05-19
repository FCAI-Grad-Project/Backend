import { describe, it, expect } from "bun:test";
import request from "supertest";
import { StatusCodes } from "http-status-codes";
import { app } from "../../../app";

const BASE = "/api/health-check";

describe("Health Check API", () => {
  it("GET / - returns service is healthy", async () => {
    const { status, body } = await request(app).get(`${BASE}/`);

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.message).toBe("service is healthy");
    expect(body.data).toBeUndefined();
  });

  it("GET /db - returns database is healthy", async () => {
    const { status, body } = await request(app).get(`${BASE}/db`);

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.message).toBe("database is healthy");
  });

  it("GET /redis - returns redis is healthy", async () => {
    const { status, body } = await request(app).get(`${BASE}/redis`);

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.message).toBe("redis is healthy");
  });

  it("GET /storage - returns storage is healthy", async () => {
    const { status, body } = await request(app).get(`${BASE}/storage`);

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.message).toBe("storage is healthy");
  });

  it("GET /overall - returns all services status", async () => {
    const { status, body } = await request(app).get(`${BASE}/overall`);

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.message).toBe("all services are healthy");
    expect(body.data).toMatchObject({
      database: "healthy",
      redis: "healthy",
      storage: "healthy",
    });
  });
});
