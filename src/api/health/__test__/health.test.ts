import { describe, it, expect } from "bun:test";
import request from "supertest";
import { StatusCodes } from "http-status-codes";
import { app } from "../../../app";

describe("Health Check API endpoints", () => {
  it("GET / - success", async () => {
    const response = await request(app).get("/health-check");
    const result = response.body;

    expect(response.status).toEqual(StatusCodes.OK);
    expect(result.success).toBeTruthy();
    expect(result.data).toBeUndefined();
    expect(result.message).toEqual("service is healthy");
  });
});
