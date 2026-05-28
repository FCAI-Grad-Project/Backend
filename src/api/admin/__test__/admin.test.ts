import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import request from "supertest";
import { StatusCodes } from "http-status-codes";
import { AccountStatus, MealPublicRequestStatus } from "@prisma/client";
import { app } from "../../../app";
import { db } from "../../../lib/db";
import {
  handleApprovalResult,
  handleApprovalFailed,
} from "../../../queues/mealApprovalConsumer";

const BASE = "/api/admin/meals";
const AUTH_BASE = "/api/auth";

const ADMIN = { email: "admin@app.com", password: "Admin@123456" };
const USER = { email: "user@app.com", password: "User@123456" };

async function login(credentials: { email: string; password: string }) {
  const { body } = await request(app)
    .post(`${AUTH_BASE}/login`)
    .send(credentials);
  return body.data as { access_token: string; refresh_token: string };
}

function authHeader(token: string) {
  return { Authorization: `Bearer ${token}` };
}

const MEAL_PAYLOAD = {
  name: "Admin Test Meal",
  type: "LUNCH" as const,
  protein_grams: 30,
  carb_grams: 50,
  fat_grams: 10,
  serving_size: 300,
  serving_unit: "g",
  estimated_time_to_prepare_min: 20,
};

let admin_token: string;
let user_token: string;
let user_id: string;

beforeAll(async () => {
  const [adminAuth, userAuth] = await Promise.all([login(ADMIN), login(USER)]);
  admin_token = adminAuth.access_token;
  user_token = userAuth.access_token;

  const user = await db.user.findUnique({ where: { email: USER.email } });
  user_id = user!.id;
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function createMeal(token: string) {
  const { body } = await request(app)
    .post("/api/meals")
    .set(authHeader(token))
    .send(MEAL_PAYLOAD);
  return body.data as { id: string };
}

/** Creates a meal and a PENDING_AUTO request for it (simulating user submission). */
async function createMealWithPendingAutoRequest(user_token: string) {
  const meal = await createMeal(user_token);
  const req = await db.mealPublicRequest.create({
    data: {
      meal_id: meal.id,
      requested_by: user_id,
      status: MealPublicRequestStatus.PENDING_AUTO,
    },
  });
  return { meal_id: meal.id, request_id: req.id };
}

/** Creates a meal and a PENDING_ADMIN request (simulating worker rejection). */
async function createMealWithPendingAdminRequest(user_token: string) {
  const meal = await createMeal(user_token);
  const req = await db.mealPublicRequest.create({
    data: {
      meal_id: meal.id,
      requested_by: user_id,
      status: MealPublicRequestStatus.PENDING_ADMIN,
    },
  });
  return { meal_id: meal.id, request_id: req.id };
}

// ─── GET /admin/meals/pending ─────────────────────────────────────────────────

describe("GET /admin/meals/pending", () => {
  let pending_admin_meal_id: string;
  let pending_auto_meal_id: string;

  beforeAll(async () => {
    const [r1, r2] = await Promise.all([
      createMealWithPendingAdminRequest(user_token),
      createMealWithPendingAutoRequest(user_token),
    ]);
    pending_admin_meal_id = r1.meal_id;
    pending_auto_meal_id = r2.meal_id;
  });

  afterAll(async () => {
    await db.meal.deleteMany({
      where: { id: { in: [pending_admin_meal_id, pending_auto_meal_id] } },
    });
  });

  it("401: unauthenticated cannot access pending meals", async () => {
    const { status } = await request(app).get(`${BASE}/pending`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: regular user cannot access pending meals", async () => {
    const { status } = await request(app)
      .get(`${BASE}/pending`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("200: admin sees PENDING_ADMIN meals in the queue", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/pending`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.OK);
    const ids = body.data.meals.map((m: any) => m.id);
    expect(ids).toContain(pending_admin_meal_id);
  });

  it("200: PENDING_AUTO meals are NOT shown (worker still processing)", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/pending`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.OK);
    const ids = body.data.meals.map((m: any) => m.id);
    expect(ids).not.toContain(pending_auto_meal_id);
  });

  it("200: response includes pagination meta", async () => {
    const { body } = await request(app)
      .get(`${BASE}/pending`)
      .set(authHeader(admin_token));
    expect(body.data.meta).toBeDefined();
    expect(typeof body.data.meta.total).toBe("number");
  });
});

// ─── PATCH /admin/meals/:meal_id/approve ─────────────────────────────────────

describe("PATCH /admin/meals/:meal_id/approve", () => {
  it("401: unauthenticated cannot approve", async () => {
    const { meal_id } = await createMealWithPendingAdminRequest(user_token);
    const { status } = await request(app)
      .patch(`${BASE}/${meal_id}/approve`)
      .send({ is_public: true, is_approved: true });
    await db.meal.delete({ where: { id: meal_id } });
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: regular user cannot approve", async () => {
    const { meal_id } = await createMealWithPendingAdminRequest(user_token);
    const { status } = await request(app)
      .patch(`${BASE}/${meal_id}/approve`)
      .set(authHeader(user_token))
      .send({ is_public: true, is_approved: true });
    await db.meal.delete({ where: { id: meal_id } });
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("400: missing is_public field", async () => {
    const { meal_id } = await createMealWithPendingAdminRequest(user_token);
    const { status } = await request(app)
      .patch(`${BASE}/${meal_id}/approve`)
      .set(authHeader(admin_token))
      .send({ is_approved: true });
    await db.meal.delete({ where: { id: meal_id } });
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("200: admin approves PENDING_ADMIN meal → APPROVED + is_public + is_approved", async () => {
    const { meal_id, request_id } = await createMealWithPendingAdminRequest(user_token);

    const { status, body } = await request(app)
      .patch(`${BASE}/${meal_id}/approve`)
      .set(authHeader(admin_token))
      .send({ is_public: true, is_approved: true });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.visibility.is_public).toBe(true);
    expect(body.data.visibility.is_approved).toBe(true);

    const req = await db.mealPublicRequest.findUnique({ where: { id: request_id } });
    expect(req?.status).toBe(MealPublicRequestStatus.APPROVED);

    await db.meal.delete({ where: { id: meal_id } });
  });

  it("200: admin rejects PENDING_ADMIN meal → REJECTED + is_public false", async () => {
    const { meal_id, request_id } = await createMealWithPendingAdminRequest(user_token);

    const { status, body } = await request(app)
      .patch(`${BASE}/${meal_id}/approve`)
      .set(authHeader(admin_token))
      .send({ is_public: false, rejection_reason: "Inappropriate content" });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.visibility.is_public).toBe(false);

    const req = await db.mealPublicRequest.findUnique({ where: { id: request_id } });
    expect(req?.status).toBe(MealPublicRequestStatus.REJECTED);
    expect(req?.rejection_reason).toBe("Inappropriate content");

    await db.meal.delete({ where: { id: meal_id } });
  });

  it("200: admin can fast-track approve a PENDING_AUTO meal (before worker responds)", async () => {
    const { meal_id, request_id } = await createMealWithPendingAutoRequest(user_token);

    const { status } = await request(app)
      .patch(`${BASE}/${meal_id}/approve`)
      .set(authHeader(admin_token))
      .send({ is_public: true, is_approved: true });

    expect(status).toBe(StatusCodes.OK);

    const req = await db.mealPublicRequest.findUnique({ where: { id: request_id } });
    expect(req?.status).toBe(MealPublicRequestStatus.APPROVED);

    await db.meal.delete({ where: { id: meal_id } });
  });

  it("200: admin can approve a meal with no existing request (direct admin creation)", async () => {
    const meal = await createMeal(admin_token);

    const { status, body } = await request(app)
      .patch(`${BASE}/${meal.id}/approve`)
      .set(authHeader(admin_token))
      .send({ is_public: true, is_approved: true });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.visibility.is_public).toBe(true);

    await db.meal.delete({ where: { id: meal.id } });
  });
});

// ─── Consumer: handleApprovalResult ──────────────────────────────────────────

describe("Consumer: handleApprovalResult", () => {
  it("worker approved → status becomes AUTO_APPROVED and visibility set to public", async () => {
    const meal = await createMeal(user_token);
    const req = await db.mealPublicRequest.create({
      data: {
        meal_id: meal.id,
        requested_by: user_id,
        status: MealPublicRequestStatus.PENDING_AUTO,
      },
    });

    await handleApprovalResult({ meal_id: meal.id, approved: true });

    const updated = await db.mealPublicRequest.findUnique({ where: { id: req.id } });
    const visibility = await db.mealVisibility.findUnique({ where: { meal_id: meal.id } });

    expect(updated?.status).toBe(MealPublicRequestStatus.AUTO_APPROVED);
    expect(visibility?.is_public).toBe(true);
    expect(visibility?.is_approved).toBe(true);

    await db.meal.delete({ where: { id: meal.id } });
  });

  it("worker rejected → status becomes PENDING_ADMIN and visibility stays private", async () => {
    const meal = await createMeal(user_token);
    const req = await db.mealPublicRequest.create({
      data: {
        meal_id: meal.id,
        requested_by: user_id,
        status: MealPublicRequestStatus.PENDING_AUTO,
      },
    });

    await handleApprovalResult({
      meal_id: meal.id,
      approved: false,
      failed_stage: "text_toxicity",
    });

    const updated = await db.mealPublicRequest.findUnique({ where: { id: req.id } });
    const visibility = await db.mealVisibility.findUnique({ where: { meal_id: meal.id } });

    expect(updated?.status).toBe(MealPublicRequestStatus.PENDING_ADMIN);
    // Visibility unchanged — meal stays private
    expect(visibility?.is_public ?? false).toBe(false);

    await db.meal.delete({ where: { id: meal.id } });
  });

  it("admin already approved before worker returns → consumer is a no-op", async () => {
    const meal = await createMeal(user_token);
    // Admin already acted: request is APPROVED, no PENDING_AUTO remains
    await db.mealPublicRequest.create({
      data: {
        meal_id: meal.id,
        requested_by: user_id,
        status: MealPublicRequestStatus.APPROVED,
      },
    });
    await db.mealVisibility.upsert({
      where: { meal_id: meal.id },
      create: { meal_id: meal.id, is_public: true, is_approved: true },
      update: { is_public: true, is_approved: true },
    });

    // Worker comes back with a rejection — should be ignored
    await handleApprovalResult({ meal_id: meal.id, approved: false });

    const visibility = await db.mealVisibility.findUnique({ where: { meal_id: meal.id } });
    // Admin's approval must not be overwritten
    expect(visibility?.is_public).toBe(true);
    expect(visibility?.is_approved).toBe(true);

    await db.meal.delete({ where: { id: meal.id } });
  });

  it("worker result for non-existent meal is handled without throwing", async () => {
    await expect(
      handleApprovalResult({ meal_id: "non-existent-id", approved: true }),
    ).resolves.toBeUndefined();
  });
});

// ─── Consumer: handleApprovalFailed ──────────────────────────────────────────

describe("Consumer: handleApprovalFailed", () => {
  it("worker crash → PENDING_AUTO becomes PENDING_ADMIN for admin review", async () => {
    const meal = await createMeal(user_token);
    const req = await db.mealPublicRequest.create({
      data: {
        meal_id: meal.id,
        requested_by: user_id,
        status: MealPublicRequestStatus.PENDING_AUTO,
      },
    });

    await handleApprovalFailed(meal.id);

    const updated = await db.mealPublicRequest.findUnique({ where: { id: req.id } });
    expect(updated?.status).toBe(MealPublicRequestStatus.PENDING_ADMIN);

    await db.meal.delete({ where: { id: meal.id } });
  });

  it("admin already acted before failure arrives → failure is a no-op", async () => {
    const meal = await createMeal(user_token);
    await db.mealPublicRequest.create({
      data: {
        meal_id: meal.id,
        requested_by: user_id,
        status: MealPublicRequestStatus.APPROVED,
      },
    });

    await expect(handleApprovalFailed(meal.id)).resolves.toBeUndefined();

    await db.meal.delete({ where: { id: meal.id } });
  });
});
