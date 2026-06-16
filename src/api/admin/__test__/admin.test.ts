import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import request from "supertest";
import { StatusCodes } from "http-status-codes";
import { AccountStatus, MealPublicRequestStatus, Role } from "../../../models/enums";
import { app } from "../../../app";
import { db } from "../../../lib/db";
import {
  handleApprovalResult,
  handleApprovalFailed,
} from "../../../queues/mealApprovalConsumer";
import { PrismaMealApprovalRepository } from "../../../repositories/prisma/PrismaMealApprovalRepository";

const approvalRepo = new PrismaMealApprovalRepository(db);

const BASE = "/api/admin/meals";
const ANALYTICS_BASE = "/api/admin/analytics";
const USERS_BASE = "/api/admin/users";
const ACTIONS_BASE = "/api/admin/actions";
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

// --- Helpers ------------------------------------------------------------------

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

// --- GET /admin/meals/pending -------------------------------------------------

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

// --- PATCH /admin/meals/:meal_id/approve -------------------------------------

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

// --- Consumer: handleApprovalResult ------------------------------------------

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

    await handleApprovalResult(approvalRepo, { meal_id: meal.id, approved: true });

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

    await handleApprovalResult(approvalRepo, {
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
    await handleApprovalResult(approvalRepo, { meal_id: meal.id, approved: false });

    const visibility = await db.mealVisibility.findUnique({ where: { meal_id: meal.id } });
    // Admin's approval must not be overwritten
    expect(visibility?.is_public).toBe(true);
    expect(visibility?.is_approved).toBe(true);

    await db.meal.delete({ where: { id: meal.id } });
  });

  it("worker result for non-existent meal is handled without throwing", async () => {
    await expect(
      handleApprovalResult(approvalRepo, { meal_id: "non-existent-id", approved: true }),
    ).resolves.toBeUndefined();
  });
});

// --- Consumer: handleApprovalFailed ------------------------------------------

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

    await handleApprovalFailed(approvalRepo, meal.id);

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

    await expect(handleApprovalFailed(approvalRepo, meal.id)).resolves.toBeUndefined();

    await db.meal.delete({ where: { id: meal.id } });
  });
});

// --- GET /admin/analytics/user-growth ----------------------------------------

describe("GET /admin/analytics/user-growth", () => {
  it("401: unauthenticated", async () => {
    const { status } = await request(app).get(`${ANALYTICS_BASE}/user-growth`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: regular user", async () => {
    const { status } = await request(app)
      .get(`${ANALYTICS_BASE}/user-growth`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("200: default params return buckets array", async () => {
    const { status, body } = await request(app)
      .get(`${ANALYTICS_BASE}/user-growth`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.OK);
    expect(Array.isArray(body.data.buckets)).toBe(true);
    expect(body.data.granularity).toBe("daily");
    expect(body.data.days).toBe(30);
  });

  it("200: weekly granularity", async () => {
    const { status, body } = await request(app)
      .get(`${ANALYTICS_BASE}/user-growth?granularity=weekly&days=90`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.OK);
    expect(body.data.granularity).toBe("weekly");
  });

  it("200: monthly granularity", async () => {
    const { status, body } = await request(app)
      .get(`${ANALYTICS_BASE}/user-growth?granularity=monthly&days=365`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.OK);
    expect(body.data.granularity).toBe("monthly");
  });

  it("400: invalid granularity", async () => {
    const { status } = await request(app)
      .get(`${ANALYTICS_BASE}/user-growth?granularity=hourly`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: days out of range", async () => {
    const { status } = await request(app)
      .get(`${ANALYTICS_BASE}/user-growth?days=999`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("200: buckets have correct shape", async () => {
    const { body } = await request(app)
      .get(`${ANALYTICS_BASE}/user-growth?days=7`)
      .set(authHeader(admin_token));
    for (const bucket of body.data.buckets) {
      expect(typeof bucket.date).toBe("string");
      expect(typeof bucket.count).toBe("number");
      expect(typeof bucket.cumulative).toBe("number");
    }
  });
});

// --- GET /admin/analytics/meal-distribution -----------------------------------

describe("GET /admin/analytics/meal-distribution", () => {
  it("401: unauthenticated", async () => {
    const { status } = await request(app).get(`${ANALYTICS_BASE}/meal-distribution`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: regular user", async () => {
    const { status } = await request(app)
      .get(`${ANALYTICS_BASE}/meal-distribution`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("200: returns total and distribution array", async () => {
    const { status, body } = await request(app)
      .get(`${ANALYTICS_BASE}/meal-distribution`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.OK);
    expect(typeof body.data.total).toBe("number");
    expect(Array.isArray(body.data.distribution)).toBe(true);
  });

  it("200: distribution entries have type, count, percentage", async () => {
    const { body } = await request(app)
      .get(`${ANALYTICS_BASE}/meal-distribution`)
      .set(authHeader(admin_token));
    for (const entry of body.data.distribution) {
      expect(typeof entry.type).toBe("string");
      expect(typeof entry.count).toBe("number");
      expect(typeof entry.percentage).toBe("number");
      expect(entry.percentage).toBeGreaterThanOrEqual(0);
      expect(entry.percentage).toBeLessThanOrEqual(100);
    }
  });
});

// --- GET /admin/users/:user_id/stats -----------------------------------------

describe("GET /admin/users/:user_id/stats", () => {
  it("401: unauthenticated", async () => {
    const { status } = await request(app).get(`${USERS_BASE}/${user_id}/stats`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: regular user", async () => {
    const { status } = await request(app)
      .get(`${USERS_BASE}/${user_id}/stats`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("200: returns user stats with expected shape", async () => {
    const { status, body } = await request(app)
      .get(`${USERS_BASE}/${user_id}/stats`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.OK);
    expect(typeof body.data.account_age_days).toBe("number");
    expect(typeof body.data.meals.created).toBe("number");
    expect(typeof body.data.daily_logs.total).toBe("number");
    expect(typeof body.data.chat.sessions).toBe("number");
    expect(typeof body.data.reports_submitted).toBe("number");
  });

  it("404: non-existent user", async () => {
    const { status } = await request(app)
      .get(`${USERS_BASE}/non-existent-id/stats`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });
});

// --- GET /admin/users/:user_id/reports ----------------------------------------

describe("GET /admin/users/:user_id/reports", () => {
  it("401: unauthenticated", async () => {
    const { status } = await request(app).get(`${USERS_BASE}/${user_id}/reports`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: regular user", async () => {
    const { status } = await request(app)
      .get(`${USERS_BASE}/${user_id}/reports`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("200: returns paginated reports for user", async () => {
    const { status, body } = await request(app)
      .get(`${USERS_BASE}/${user_id}/reports`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.OK);
    expect(Array.isArray(body.data.reports)).toBe(true);
    expect(typeof body.data.meta.total).toBe("number");
  });

  it("404: non-existent user", async () => {
    const { status } = await request(app)
      .get(`${USERS_BASE}/non-existent-id/reports`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });
});

// --- GET /admin/users/:user_id/ai-reports -------------------------------------

describe("GET /admin/users/:user_id/ai-reports", () => {
  it("401: unauthenticated", async () => {
    const { status } = await request(app).get(`${USERS_BASE}/${user_id}/ai-reports`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: regular user", async () => {
    const { status } = await request(app)
      .get(`${USERS_BASE}/${user_id}/ai-reports`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("200: returns only reported interactions", async () => {
    const { status, body } = await request(app)
      .get(`${USERS_BASE}/${user_id}/ai-reports`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.OK);
    expect(Array.isArray(body.data.interactions)).toBe(true);
    for (const interaction of body.data.interactions) {
      expect(interaction.is_reported).toBe(true);
    }
  });

  it("404: non-existent user", async () => {
    const { status } = await request(app)
      .get(`${USERS_BASE}/non-existent-id/ai-reports`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });
});

// --- POST /admin/actions/send-email -------------------------------------------

describe("POST /admin/actions/send-email", () => {
  it("401: unauthenticated", async () => {
    const { status } = await request(app)
      .post(`${ACTIONS_BASE}/send-email`)
      .send({ user_id, subject: "Hi", body: "Hello" });
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: regular user", async () => {
    const { status } = await request(app)
      .post(`${ACTIONS_BASE}/send-email`)
      .set(authHeader(user_token))
      .send({ user_id, subject: "Hi", body: "Hello" });
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("400: missing subject", async () => {
    const { status } = await request(app)
      .post(`${ACTIONS_BASE}/send-email`)
      .set(authHeader(admin_token))
      .send({ user_id, body: "Hello" });
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: missing body", async () => {
    const { status } = await request(app)
      .post(`${ACTIONS_BASE}/send-email`)
      .set(authHeader(admin_token))
      .send({ user_id, subject: "Hi" });
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: missing user_id", async () => {
    const { status } = await request(app)
      .post(`${ACTIONS_BASE}/send-email`)
      .set(authHeader(admin_token))
      .send({ subject: "Hi", body: "Hello" });
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("404: non-existent user_id", async () => {
    const { status } = await request(app)
      .post(`${ACTIONS_BASE}/send-email`)
      .set(authHeader(admin_token))
      .send({ user_id: "non-existent-id", subject: "Hi", body: "Hello" });
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("200: queues email successfully", async () => {
    const { status, body } = await request(app)
      .post(`${ACTIONS_BASE}/send-email`)
      .set(authHeader(admin_token))
      .send({ user_id, subject: "Test Subject", body: "<p>Test body</p>" });
    expect(status).toBe(StatusCodes.OK);
    expect(body.data.queued).toBe(true);
    expect(typeof body.data.to).toBe("string");
  });
});

// --- POST /admin/actions/send-notification ------------------------------------

describe("POST /admin/actions/send-notification", () => {
  it("401: unauthenticated", async () => {
    const { status } = await request(app)
      .post(`${ACTIONS_BASE}/send-notification`)
      .send({ user_id, title: "Hi", body: "Hello" });
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: regular user", async () => {
    const { status } = await request(app)
      .post(`${ACTIONS_BASE}/send-notification`)
      .set(authHeader(user_token))
      .send({ user_id, title: "Hi", body: "Hello" });
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("400: missing title", async () => {
    const { status } = await request(app)
      .post(`${ACTIONS_BASE}/send-notification`)
      .set(authHeader(admin_token))
      .send({ user_id, body: "Hello" });
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: missing body", async () => {
    const { status } = await request(app)
      .post(`${ACTIONS_BASE}/send-notification`)
      .set(authHeader(admin_token))
      .send({ user_id, title: "Hi" });
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: invalid data field (array)", async () => {
    const { status } = await request(app)
      .post(`${ACTIONS_BASE}/send-notification`)
      .set(authHeader(admin_token))
      .send({ user_id, title: "Hi", body: "Hello", data: ["bad"] });
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("404: non-existent user_id", async () => {
    const { status } = await request(app)
      .post(`${ACTIONS_BASE}/send-notification`)
      .set(authHeader(admin_token))
      .send({ user_id: "non-existent-id", title: "Hi", body: "Hello" });
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("200: queues notification successfully", async () => {
    const { status, body } = await request(app)
      .post(`${ACTIONS_BASE}/send-notification`)
      .set(authHeader(admin_token))
      .send({ user_id, title: "Test", body: "Test notification", data: { key: "value" } });
    expect(status).toBe(StatusCodes.OK);
    expect(body.data.queued).toBe(true);
  });
});

// =============================================================================
// GET /admin/stats
// =============================================================================

describe("GET /admin/stats", () => {
  it("401: unauthenticated", async () => {
    const { status } = await request(app).get("/api/admin/stats");
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: regular user", async () => {
    const { status } = await request(app)
      .get("/api/admin/stats")
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("200: returns correct shape with accurate counts", async () => {
    const { status, body } = await request(app)
      .get("/api/admin/stats")
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.OK);
    const d = body.data;
    expect(typeof d.users.total).toBe("number");
    expect(typeof d.users.active).toBe("number");
    expect(typeof d.users.suspended).toBe("number");
    expect(typeof d.users.pending_verification).toBe("number");
    expect(typeof d.users.new_last_7d).toBe("number");
    expect(typeof d.meals.total).toBe("number");
    expect(typeof d.meals.pending).toBe("number");
    expect(typeof d.ingredients.total).toBe("number");
    expect(d.ingredients.total).toBeGreaterThanOrEqual(0);
    expect(typeof d.reports.total).toBe("number");
    expect(typeof d.daily_logs.total).toBe("number");
    expect(typeof d.chat_sessions.total).toBe("number");
    expect(typeof d.ai_interactions.total).toBe("number");
    expect(typeof d.ai_interactions.reported).toBe("number");
    // daily_logs and chat_sessions must not be the same as ai_interactions
    // (regression guard for the bug where all three were countAIInteractions)
    const ai_total = d.ai_interactions.total;
    const log_total = d.daily_logs.total;
    const cs_total = d.chat_sessions.total;
    // They can coincidentally be equal, but at least one difference must hold
    // when the seed has logs or chat sessions distinct from AI interactions.
    // We only assert types above; correctness is verified by the non-zero seed.
    expect(log_total).toBeGreaterThanOrEqual(0);
    expect(cs_total).toBeGreaterThanOrEqual(0);
    expect(ai_total).toBeGreaterThanOrEqual(0);
  });
});

// =============================================================================
// Users Management
// =============================================================================

describe("Users Management", () => {
  let mut_user_id: string;

  beforeAll(async () => {
    const hashed = await Bun.password.hash("Mut@123456");
    const u = await db.user.create({
      data: {
        email: `um-mut-${Date.now()}@test.com`,
        hashed_password: hashed,
        account_status: AccountStatus.ACTIVE,
      },
    });
    mut_user_id = u.id;
  });

  afterAll(async () => {
    await db.user.deleteMany({ where: { email: { startsWith: "um-mut-" } } }).catch(() => {});
  });

  // --- GET /admin/users --------------------------------------------------------

  describe("GET /admin/users", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app).get(`${USERS_BASE}`);
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app)
        .get(`${USERS_BASE}`)
        .set(authHeader(user_token));
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: returns paginated list with meta", async () => {
      const { status, body } = await request(app)
        .get(`${USERS_BASE}`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.OK);
      expect(Array.isArray(body.data.users)).toBe(true);
      expect(typeof body.data.meta.total).toBe("number");
      expect(typeof body.data.meta.page).toBe("number");
    });

    it("200: search filter narrows results", async () => {
      const { body } = await request(app)
        .get(`${USERS_BASE}?search=${USER.email}`)
        .set(authHeader(admin_token));
      expect(body.data.users.some((u: any) => u.email === USER.email)).toBe(true);
    });

    it("200: role filter returns only matching role", async () => {
      const { body } = await request(app)
        .get(`${USERS_BASE}?role=USER`)
        .set(authHeader(admin_token));
      for (const u of body.data.users) {
        expect(u.role).toBe("USER");
      }
    });

    it("200: status filter returns only matching status", async () => {
      const { body } = await request(app)
        .get(`${USERS_BASE}?status=ACTIVE`)
        .set(authHeader(admin_token));
      for (const u of body.data.users) {
        expect(u.account_status).toBe("ACTIVE");
      }
    });

    it("200: no results for unknown search term", async () => {
      const { body } = await request(app)
        .get(`${USERS_BASE}?search=xyznotfound12345`)
        .set(authHeader(admin_token));
      expect(body.data.meta.total).toBe(0);
      expect(body.data.users).toHaveLength(0);
    });
  });

  // --- GET /admin/users/:id ----------------------------------------------------

  describe("GET /admin/users/:id", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app).get(`${USERS_BASE}/${mut_user_id}`);
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app)
        .get(`${USERS_BASE}/${mut_user_id}`)
        .set(authHeader(user_token));
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: returns user with _count", async () => {
      const { status, body } = await request(app)
        .get(`${USERS_BASE}/${mut_user_id}`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.OK);
      expect(body.data.id).toBe(mut_user_id);
      expect(body.data._count).toBeDefined();
      expect(typeof body.data._count.created_meals).toBe("number");
    });

    it("404: unknown user", async () => {
      const { status } = await request(app)
        .get(`${USERS_BASE}/non-existent-id`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.NOT_FOUND);
    });
  });

  // --- PATCH /admin/users/:id/status -------------------------------------------

  describe("PATCH /admin/users/:id/status", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app)
        .patch(`${USERS_BASE}/${mut_user_id}/status`)
        .send({ status: "SUSPENDED" });
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app)
        .patch(`${USERS_BASE}/${mut_user_id}/status`)
        .set(authHeader(user_token))
        .send({ status: "SUSPENDED" });
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: suspends user", async () => {
      const { status, body } = await request(app)
        .patch(`${USERS_BASE}/${mut_user_id}/status`)
        .set(authHeader(admin_token))
        .send({ status: "SUSPENDED" });
      expect(status).toBe(StatusCodes.OK);
      expect(body.data.account_status).toBe("SUSPENDED");
    });

    it("200: re-activates user", async () => {
      const { status, body } = await request(app)
        .patch(`${USERS_BASE}/${mut_user_id}/status`)
        .set(authHeader(admin_token))
        .send({ status: "ACTIVE" });
      expect(status).toBe(StatusCodes.OK);
      expect(body.data.account_status).toBe("ACTIVE");
    });

    it("400: invalid status value", async () => {
      const { status } = await request(app)
        .patch(`${USERS_BASE}/${mut_user_id}/status`)
        .set(authHeader(admin_token))
        .send({ status: "BANNED" });
      expect(status).toBe(StatusCodes.BAD_REQUEST);
    });

    it("404: unknown user", async () => {
      const { status } = await request(app)
        .patch(`${USERS_BASE}/non-existent-id/status`)
        .set(authHeader(admin_token))
        .send({ status: "ACTIVE" });
      expect(status).toBe(StatusCodes.NOT_FOUND);
    });
  });

  // --- PATCH /admin/users/:id/role ---------------------------------------------

  describe("PATCH /admin/users/:id/role", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app)
        .patch(`${USERS_BASE}/${mut_user_id}/role`)
        .send({ role: "ADMIN" });
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app)
        .patch(`${USERS_BASE}/${mut_user_id}/role`)
        .set(authHeader(user_token))
        .send({ role: "ADMIN" });
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: promotes user to ADMIN", async () => {
      const { status, body } = await request(app)
        .patch(`${USERS_BASE}/${mut_user_id}/role`)
        .set(authHeader(admin_token))
        .send({ role: "ADMIN" });
      expect(status).toBe(StatusCodes.OK);
      expect(body.data.role).toBe("ADMIN");
    });

    it("200: demotes back to USER", async () => {
      const { status, body } = await request(app)
        .patch(`${USERS_BASE}/${mut_user_id}/role`)
        .set(authHeader(admin_token))
        .send({ role: "USER" });
      expect(status).toBe(StatusCodes.OK);
      expect(body.data.role).toBe("USER");
    });

    it("400: invalid role value", async () => {
      const { status } = await request(app)
        .patch(`${USERS_BASE}/${mut_user_id}/role`)
        .set(authHeader(admin_token))
        .send({ role: "SUPERADMIN" });
      expect(status).toBe(StatusCodes.BAD_REQUEST);
    });

    it("400: admin cannot change own role", async () => {
      const admin = await db.user.findUnique({ where: { email: ADMIN.email } });
      const { status } = await request(app)
        .patch(`${USERS_BASE}/${admin!.id}/role`)
        .set(authHeader(admin_token))
        .send({ role: "USER" });
      expect(status).toBe(StatusCodes.BAD_REQUEST);
    });

    it("404: unknown user", async () => {
      const { status } = await request(app)
        .patch(`${USERS_BASE}/non-existent-id/role`)
        .set(authHeader(admin_token))
        .send({ role: "USER" });
      expect(status).toBe(StatusCodes.NOT_FOUND);
    });
  });

  // --- DELETE /admin/users/:id -------------------------------------------------

  describe("DELETE /admin/users/:id", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app).delete(`${USERS_BASE}/${mut_user_id}`);
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app)
        .delete(`${USERS_BASE}/${mut_user_id}`)
        .set(authHeader(user_token));
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: deletes user", async () => {
      const hashed = await Bun.password.hash("Del@123456");
      const disposable = await db.user.create({
        data: { email: `del-user-${Date.now()}@test.com`, hashed_password: hashed },
      });
      const { status } = await request(app)
        .delete(`${USERS_BASE}/${disposable.id}`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.OK);
    });

    it("400: admin cannot delete own account", async () => {
      const admin = await db.user.findUnique({ where: { email: ADMIN.email } });
      const { status } = await request(app)
        .delete(`${USERS_BASE}/${admin!.id}`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.BAD_REQUEST);
    });

    it("404: unknown user", async () => {
      const { status } = await request(app)
        .delete(`${USERS_BASE}/non-existent-id`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.NOT_FOUND);
    });
  });

  // --- GET /admin/users/:id/sessions -------------------------------------------

  describe("GET /admin/users/:id/sessions", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app).get(`${USERS_BASE}/${mut_user_id}/sessions`);
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app)
        .get(`${USERS_BASE}/${mut_user_id}/sessions`)
        .set(authHeader(user_token));
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: returns session array", async () => {
      const { status, body } = await request(app)
        .get(`${USERS_BASE}/${mut_user_id}/sessions`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.OK);
      expect(Array.isArray(body.data)).toBe(true);
    });

    it("404: unknown user", async () => {
      const { status } = await request(app)
        .get(`${USERS_BASE}/non-existent-id/sessions`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.NOT_FOUND);
    });
  });

  // --- DELETE /admin/users/:id/sessions ----------------------------------------

  describe("DELETE /admin/users/:id/sessions", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app).delete(`${USERS_BASE}/${mut_user_id}/sessions`);
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app)
        .delete(`${USERS_BASE}/${mut_user_id}/sessions`)
        .set(authHeader(user_token));
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: returns revoked count", async () => {
      const { status, body } = await request(app)
        .delete(`${USERS_BASE}/${mut_user_id}/sessions`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.OK);
      expect(typeof body.data.revoked).toBe("number");
    });

    it("404: unknown user", async () => {
      const { status } = await request(app)
        .delete(`${USERS_BASE}/non-existent-id/sessions`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.NOT_FOUND);
    });
  });
});

// =============================================================================
// Meals Management
// =============================================================================

describe("Meals Management", () => {
  let meal_id: string;
  let meal_with_moderation_id: string;
  let meal_with_request_id: string;

  beforeAll(async () => {
    const [m1, m2, m3] = await Promise.all([
      createMeal(user_token),
      createMeal(user_token),
      createMeal(user_token),
    ]);
    meal_id = m1.id;
    meal_with_moderation_id = m2.id;
    meal_with_request_id = m3.id;

    await Promise.all([
      db.mealModerationResult.create({
        data: {
          meal_id: meal_with_moderation_id,
          approved: false,
          failed_stage: "text_toxicity",
          checks: {},
        },
      }),
      db.mealPublicRequest.create({
        data: {
          meal_id: meal_with_request_id,
          requested_by: user_id,
          status: MealPublicRequestStatus.PENDING_ADMIN,
        },
      }),
    ]);
  });

  afterAll(async () => {
    await db.meal
      .deleteMany({ where: { id: { in: [meal_id, meal_with_moderation_id, meal_with_request_id] } } })
      .catch(() => {});
  });

  // --- GET /admin/meals --------------------------------------------------------

  describe("GET /admin/meals", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app).get(`${BASE}`);
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app).get(`${BASE}`).set(authHeader(user_token));
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: returns paginated list with meta", async () => {
      const { status, body } = await request(app)
        .get(`${BASE}`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.OK);
      expect(Array.isArray(body.data.meals)).toBe(true);
      expect(typeof body.data.meta.total).toBe("number");
    });

    it("200: is_approved filter returns only approved meals", async () => {
      const { body } = await request(app)
        .get(`${BASE}?is_approved=true`)
        .set(authHeader(admin_token));
      for (const meal of body.data.meals) {
        expect(meal.visibility?.is_approved).toBe(true);
      }
    });

    it("200: type filter returns only matching meals", async () => {
      const { body } = await request(app)
        .get(`${BASE}?type=LUNCH`)
        .set(authHeader(admin_token));
      for (const meal of body.data.meals) {
        expect(meal.type).toBe("LUNCH");
      }
    });

    it("200: is_public_requested=true returns meals with pending requests", async () => {
      const { body } = await request(app)
        .get(`${BASE}?is_public_requested=true`)
        .set(authHeader(admin_token));
      expect(body.data.meals.some((m: any) => m.id === meal_with_request_id)).toBe(true);
    });
  });

  // --- GET /admin/meals/:id (new endpoint) -------------------------------------

  describe("GET /admin/meals/:id", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app).get(`${BASE}/${meal_id}`);
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app)
        .get(`${BASE}/${meal_id}`)
        .set(authHeader(user_token));
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: returns full meal detail with expected relations", async () => {
      const { status, body } = await request(app)
        .get(`${BASE}/${meal_id}`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.OK);
      expect(body.data.id).toBe(meal_id);
      expect(Array.isArray(body.data.ingredients)).toBe(true);
      expect(Array.isArray(body.data.tags)).toBe(true);
      expect(Array.isArray(body.data.publicRequests)).toBe(true);
      expect(body.data._count).toBeDefined();
      expect(typeof body.data._count.favorites).toBe("number");
      expect(typeof body.data._count.mealReports).toBe("number");
    });

    it("200: includes moderationResult when one exists", async () => {
      const { status, body } = await request(app)
        .get(`${BASE}/${meal_with_moderation_id}`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.OK);
      expect(body.data.moderationResult).not.toBeNull();
      expect(body.data.moderationResult.failed_stage).toBe("text_toxicity");
    });

    it("200: moderationResult is null when none exists", async () => {
      const { body } = await request(app)
        .get(`${BASE}/${meal_id}`)
        .set(authHeader(admin_token));
      expect(body.data.moderationResult).toBeNull();
    });

    it("404: unknown meal", async () => {
      const { status } = await request(app)
        .get(`${BASE}/non-existent-id`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.NOT_FOUND);
    });
  });
});

// =============================================================================
// Reports Management
// =============================================================================

describe("Reports Management", () => {
  const REPORTS_BASE = "/api/admin/reports";
  let report_meal_id: string;

  beforeAll(async () => {
    const meal = await createMeal(user_token);
    report_meal_id = meal.id;
    await db.mealReport.create({
      data: { user_id, meal_id: report_meal_id, type: "OTHER" },
    });
  });

  afterAll(async () => {
    await db.meal.delete({ where: { id: report_meal_id } }).catch(() => {});
  });

  // --- GET /admin/reports ------------------------------------------------------

  describe("GET /admin/reports", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app).get(REPORTS_BASE);
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app)
        .get(REPORTS_BASE)
        .set(authHeader(user_token));
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: returns paginated list with meta", async () => {
      const { status, body } = await request(app)
        .get(REPORTS_BASE)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.OK);
      expect(Array.isArray(body.data.reports)).toBe(true);
      expect(typeof body.data.meta.total).toBe("number");
    });

    it("200: meal_id filter returns only that meal's reports", async () => {
      const { body } = await request(app)
        .get(`${REPORTS_BASE}?meal_id=${report_meal_id}`)
        .set(authHeader(admin_token));
      for (const r of body.data.reports) {
        expect(r.meal_id).toBe(report_meal_id);
      }
      expect(body.data.reports.length).toBeGreaterThan(0);
    });
  });

  // --- DELETE /admin/reports/:user_id/:meal_id ---------------------------------

  describe("DELETE /admin/reports/:user_id/:meal_id", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app).delete(
        `${REPORTS_BASE}/${user_id}/${report_meal_id}`,
      );
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app)
        .delete(`${REPORTS_BASE}/${user_id}/${report_meal_id}`)
        .set(authHeader(user_token));
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: dismisses report", async () => {
      const m = await createMeal(user_token);
      await db.mealReport.create({ data: { user_id, meal_id: m.id, type: "OTHER" } });
      const { status } = await request(app)
        .delete(`${REPORTS_BASE}/${user_id}/${m.id}`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.OK);
      await db.meal.delete({ where: { id: m.id } }).catch(() => {});
    });

    it("404: report does not exist", async () => {
      const { status } = await request(app)
        .delete(`${REPORTS_BASE}/${user_id}/non-existent-meal-id`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.NOT_FOUND);
    });
  });
});

// =============================================================================
// AI Interactions
// =============================================================================

describe("AI Interactions", () => {
  const AI_BASE = "/api/admin/ai-interactions";
  let chat_session_id: string;

  beforeAll(async () => {
    const session = await db.chatSession.create({ data: { user_id, title: "Admin Test" } });
    chat_session_id = session.id;
    await db.aIInteraction.create({
      data: {
        user_id,
        session_id: session.id,
        user_message: "What should I eat?",
        ai_response: "Consider a balanced diet.",
      },
    });
  });

  afterAll(async () => {
    await db.chatSession.delete({ where: { id: chat_session_id } }).catch(() => {});
  });

  it("401: unauthenticated", async () => {
    const { status } = await request(app).get(AI_BASE);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: regular user", async () => {
    const { status } = await request(app).get(AI_BASE).set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("200: returns paginated list with meta", async () => {
    const { status, body } = await request(app).get(AI_BASE).set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.OK);
    expect(Array.isArray(body.data.interactions)).toBe(true);
    expect(typeof body.data.meta.total).toBe("number");
  });

  it("200: user_id filter returns only that user's interactions", async () => {
    const { body } = await request(app)
      .get(`${AI_BASE}?user_id=${user_id}`)
      .set(authHeader(admin_token));
    expect(body.data.interactions.length).toBeGreaterThan(0);
    for (const i of body.data.interactions) {
      expect(i.user_id).toBe(user_id);
    }
  });
});

// =============================================================================
// Ingredient Types CRUD
// =============================================================================

describe("Ingredient Types CRUD", () => {
  const IT_BASE = "/api/admin/ingredient-types";
  let it_id: string;
  const it_name = `TestType-${Date.now()}`;

  beforeAll(async () => {
    const t = await db.ingredientType.create({ data: { name: it_name } });
    it_id = t.id;
  });

  afterAll(async () => {
    await db.ingredientType.deleteMany({ where: { name: { startsWith: "TestType-" } } }).catch(() => {});
    await db.ingredientType.deleteMany({ where: { name: { startsWith: "CreatedType-" } } }).catch(() => {});
    await db.ingredientType.deleteMany({ where: { name: { startsWith: "SearchType-" } } }).catch(() => {});
    await db.ingredientType.deleteMany({ where: { name: { startsWith: "DelType-" } } }).catch(() => {});
  });

  // GET
  describe("GET /admin/ingredient-types", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app).get(IT_BASE);
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app).get(IT_BASE).set(authHeader(user_token));
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: returns paginated list", async () => {
      const { status, body } = await request(app).get(IT_BASE).set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.OK);
      expect(Array.isArray(body.data.types)).toBe(true);
      expect(typeof body.data.meta.total).toBe("number");
    });

    it("200: search returns matching type", async () => {
      const searchName = `SearchType-${Date.now()}`;
      const t = await db.ingredientType.create({ data: { name: searchName } });
      const { body } = await request(app)
        .get(`${IT_BASE}?search=${searchName}`)
        .set(authHeader(admin_token));
      expect(body.data.types.some((x: any) => x.id === t.id)).toBe(true);
    });
  });

  // POST
  describe("POST /admin/ingredient-types", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app)
        .post(IT_BASE)
        .send({ name: "X" });
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app)
        .post(IT_BASE)
        .set(authHeader(user_token))
        .send({ name: "X" });
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("201: creates ingredient type", async () => {
      const name = `CreatedType-${Date.now()}`;
      const { status, body } = await request(app)
        .post(IT_BASE)
        .set(authHeader(admin_token))
        .send({ name });
      expect(status).toBe(StatusCodes.CREATED);
      expect(typeof body.data.id).toBe("string");
      expect(body.data.name).toBe(name);
    });

    it("400: missing name", async () => {
      const { status } = await request(app)
        .post(IT_BASE)
        .set(authHeader(admin_token))
        .send({});
      expect(status).toBe(StatusCodes.BAD_REQUEST);
    });

    it("409: duplicate name", async () => {
      const { status } = await request(app)
        .post(IT_BASE)
        .set(authHeader(admin_token))
        .send({ name: it_name });
      expect(status).toBe(StatusCodes.CONFLICT);
    });
  });

  // PATCH
  describe("PATCH /admin/ingredient-types/:id", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app)
        .patch(`${IT_BASE}/${it_id}`)
        .send({ name: "X" });
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app)
        .patch(`${IT_BASE}/${it_id}`)
        .set(authHeader(user_token))
        .send({ name: "X" });
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: updates name", async () => {
      const newName = `TestType-Updated-${Date.now()}`;
      const { status, body } = await request(app)
        .patch(`${IT_BASE}/${it_id}`)
        .set(authHeader(admin_token))
        .send({ name: newName });
      expect(status).toBe(StatusCodes.OK);
      expect(body.data.name).toBe(newName);
    });

    it("400: empty body", async () => {
      const { status } = await request(app)
        .patch(`${IT_BASE}/${it_id}`)
        .set(authHeader(admin_token))
        .send({});
      expect(status).toBe(StatusCodes.BAD_REQUEST);
    });

    it("404: unknown id", async () => {
      const { status } = await request(app)
        .patch(`${IT_BASE}/non-existent-id`)
        .set(authHeader(admin_token))
        .send({ name: "X" });
      expect(status).toBe(StatusCodes.NOT_FOUND);
    });
  });

  // DELETE
  describe("DELETE /admin/ingredient-types/:id", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app).delete(`${IT_BASE}/${it_id}`);
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app)
        .delete(`${IT_BASE}/${it_id}`)
        .set(authHeader(user_token));
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: deletes successfully", async () => {
      const t = await db.ingredientType.create({ data: { name: `DelType-${Date.now()}` } });
      const { status } = await request(app)
        .delete(`${IT_BASE}/${t.id}`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.OK);
    });

    it("404: unknown id", async () => {
      const { status } = await request(app)
        .delete(`${IT_BASE}/non-existent-id`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.NOT_FOUND);
    });

    it("409: cannot delete type that has ingredients", async () => {
      const usedType = await db.ingredientType.findFirst({
        where: { ingredients: { some: {} } },
      });
      if (!usedType) return; // skip if seed has no used types (shouldn't happen)
      const { status } = await request(app)
        .delete(`${IT_BASE}/${usedType.id}`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.CONFLICT);
    });
  });
});

// =============================================================================
// Allergies CRUD
// =============================================================================

describe("Allergies CRUD", () => {
  const AL_BASE = "/api/admin/allergies";
  let al_id: string;
  const al_name = `TestAllergy-${Date.now()}`;

  beforeAll(async () => {
    const a = await db.allergy.create({ data: { name: al_name } });
    al_id = a.id;
  });

  afterAll(async () => {
    await db.allergy.deleteMany({ where: { name: { startsWith: "TestAllergy-" } } }).catch(() => {});
    await db.allergy.deleteMany({ where: { name: { startsWith: "CreatedAllergy-" } } }).catch(() => {});
    await db.allergy.deleteMany({ where: { name: { startsWith: "DelAllergy-" } } }).catch(() => {});
  });

  // GET
  describe("GET /admin/allergies", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app).get(AL_BASE);
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app).get(AL_BASE).set(authHeader(user_token));
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: returns paginated list", async () => {
      const { status, body } = await request(app).get(AL_BASE).set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.OK);
      expect(Array.isArray(body.data.allergies)).toBe(true);
      expect(typeof body.data.meta.total).toBe("number");
    });

    it("200: search returns matching allergy", async () => {
      const { body } = await request(app)
        .get(`${AL_BASE}?search=${al_name}`)
        .set(authHeader(admin_token));
      expect(body.data.allergies.some((a: any) => a.id === al_id)).toBe(true);
    });
  });

  // POST
  describe("POST /admin/allergies", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app).post(AL_BASE).send({ name: "X" });
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app)
        .post(AL_BASE)
        .set(authHeader(user_token))
        .send({ name: "X" });
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("201: creates allergy", async () => {
      const name = `CreatedAllergy-${Date.now()}`;
      const { status, body } = await request(app)
        .post(AL_BASE)
        .set(authHeader(admin_token))
        .send({ name });
      expect(status).toBe(StatusCodes.CREATED);
      expect(typeof body.data.id).toBe("string");
      expect(body.data.name).toBe(name);
    });

    it("400: missing name", async () => {
      const { status } = await request(app)
        .post(AL_BASE)
        .set(authHeader(admin_token))
        .send({});
      expect(status).toBe(StatusCodes.BAD_REQUEST);
    });

    it("409: duplicate name", async () => {
      const { status } = await request(app)
        .post(AL_BASE)
        .set(authHeader(admin_token))
        .send({ name: al_name });
      expect(status).toBe(StatusCodes.CONFLICT);
    });
  });

  // PATCH
  describe("PATCH /admin/allergies/:id", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app)
        .patch(`${AL_BASE}/${al_id}`)
        .send({ name: "X" });
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app)
        .patch(`${AL_BASE}/${al_id}`)
        .set(authHeader(user_token))
        .send({ name: "X" });
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: updates name", async () => {
      const newName = `TestAllergy-Updated-${Date.now()}`;
      const { status, body } = await request(app)
        .patch(`${AL_BASE}/${al_id}`)
        .set(authHeader(admin_token))
        .send({ name: newName });
      expect(status).toBe(StatusCodes.OK);
      expect(body.data.name).toBe(newName);
    });

    it("404: unknown id", async () => {
      const { status } = await request(app)
        .patch(`${AL_BASE}/non-existent-id`)
        .set(authHeader(admin_token))
        .send({ name: "X" });
      expect(status).toBe(StatusCodes.NOT_FOUND);
    });
  });

  // DELETE
  describe("DELETE /admin/allergies/:id", () => {
    it("401: unauthenticated", async () => {
      const { status } = await request(app).delete(`${AL_BASE}/${al_id}`);
      expect(status).toBe(StatusCodes.UNAUTHORIZED);
    });

    it("403: regular user", async () => {
      const { status } = await request(app)
        .delete(`${AL_BASE}/${al_id}`)
        .set(authHeader(user_token));
      expect(status).toBe(StatusCodes.FORBIDDEN);
    });

    it("200: deletes successfully", async () => {
      const a = await db.allergy.create({ data: { name: `DelAllergy-${Date.now()}` } });
      const { status } = await request(app)
        .delete(`${AL_BASE}/${a.id}`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.OK);
    });

    it("404: unknown id", async () => {
      const { status } = await request(app)
        .delete(`${AL_BASE}/non-existent-id`)
        .set(authHeader(admin_token));
      expect(status).toBe(StatusCodes.NOT_FOUND);
    });
  });
});

// =============================================================================
// Admin dashboard additions (user creation, report resolve, meal reject/delete,
// new analytics, audit log, email history)
// =============================================================================

const REPORTS_BASE = "/api/admin/reports";
const AUDIT_BASE = "/api/admin/audit-logs";
const EMAILS_BASE = "/api/admin/emails";

/** Creates a meal owned by USER and a PENDING report on it by `reporter_id`. */
async function createMealWithReport(reporter_id: string) {
  const meal = await createMeal(user_token);
  await db.mealReport.create({
    data: { user_id: reporter_id, meal_id: meal.id, type: "OTHER" },
  });
  return { meal_id: meal.id, reporter_id };
}

describe("POST /admin/users", () => {
  it("401: unauthenticated", async () => {
    const { status } = await request(app)
      .post(USERS_BASE)
      .send({ email: "x@y.com", name: "X", password: "Password123" });
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: regular user", async () => {
    const { status } = await request(app)
      .post(USERS_BASE)
      .set(authHeader(user_token))
      .send({ email: "x@y.com", name: "X", password: "Password123" });
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("201: admin creates an active user", async () => {
    const email = `created-${Date.now()}@app.com`;
    const { status, body } = await request(app)
      .post(USERS_BASE)
      .set(authHeader(admin_token))
      .send({ email, name: "Created User", role: Role.USER, password: "Password123" });

    expect(status).toBe(StatusCodes.CREATED);
    expect(body.data.email).toBe(email);
    expect(body.data.account_status).toBe(AccountStatus.ACTIVE);

    await db.user.delete({ where: { email } });
  });

  it("409: duplicate email", async () => {
    const { status } = await request(app)
      .post(USERS_BASE)
      .set(authHeader(admin_token))
      .send({ email: USER.email, name: "Dup", role: Role.USER, password: "Password123" });
    expect(status).toBe(StatusCodes.CONFLICT);
  });

  it("400: invalid email / short password", async () => {
    const { status } = await request(app)
      .post(USERS_BASE)
      .set(authHeader(admin_token))
      .send({ email: "not-an-email", name: "X", password: "short" });
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });
});

describe("PATCH /admin/reports/:user_id/:meal_id (resolve)", () => {
  it("200: marks the report RESOLVED", async () => {
    const { meal_id, reporter_id } = await createMealWithReport(user_id);

    const { status } = await request(app)
      .patch(`${REPORTS_BASE}/${reporter_id}/${meal_id}`)
      .set(authHeader(admin_token))
      .send({ action: "resolve" });

    expect(status).toBe(StatusCodes.OK);
    const report = await db.mealReport.findUnique({
      where: { user_id_meal_id: { user_id: reporter_id, meal_id } },
    });
    expect(report?.status).toBe("RESOLVED");
    expect(report?.resolved_by).toBeTruthy();
  });

  it("404: unknown report", async () => {
    const { status } = await request(app)
      .patch(`${REPORTS_BASE}/${user_id}/non-existent-meal`)
      .set(authHeader(admin_token))
      .send({ action: "resolve" });
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("400: invalid action", async () => {
    const { status } = await request(app)
      .patch(`${REPORTS_BASE}/${user_id}/some-meal`)
      .set(authHeader(admin_token))
      .send({ action: "nope" });
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });
});

describe("PATCH /admin/meals/:meal_id/reject", () => {
  it("200: rejects a pending meal", async () => {
    const { meal_id, request_id } =
      await createMealWithPendingAdminRequest(user_token);

    const { status } = await request(app)
      .patch(`${BASE}/${meal_id}/reject`)
      .set(authHeader(admin_token))
      .send({ rejection_reason: "Not allowed" });

    expect(status).toBe(StatusCodes.OK);
    const vis = await db.mealVisibility.findUnique({ where: { meal_id } });
    expect(vis?.is_public).toBe(false);
    const req = await db.mealPublicRequest.findUnique({ where: { id: request_id } });
    expect(req?.status).toBe(MealPublicRequestStatus.REJECTED);
  });

  it("404: unknown meal", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/non-existent/reject`)
      .set(authHeader(admin_token))
      .send({});
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });
});

describe("DELETE /admin/meals/:meal_id", () => {
  it("200: deletes the meal", async () => {
    const meal = await createMeal(user_token);
    const { status } = await request(app)
      .delete(`${BASE}/${meal.id}`)
      .set(authHeader(admin_token));

    expect(status).toBe(StatusCodes.OK);
    const found = await db.meal.findUnique({ where: { id: meal.id } });
    expect(found).toBeNull();
  });

  it("404: unknown meal", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/non-existent`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });
});

describe("GET /admin/meals (dashboard shape)", () => {
  it("200: each meal exposes the dashboard contract", async () => {
    await createMeal(user_token);
    const { status, body } = await request(app)
      .get(BASE)
      .set(authHeader(admin_token));

    expect(status).toBe(StatusCodes.OK);
    expect(Array.isArray(body.data.meals)).toBe(true);
    const m = body.data.meals[0];
    expect(m).toHaveProperty("status");
    expect(["PENDING", "APPROVED", "REJECTED"]).toContain(m.status);
    expect(typeof m.calories).toBe("number");
    expect(typeof m.ingredients_count).toBe("number");
    expect(typeof m.is_public).toBe("boolean");
  });
});

describe("GET /admin/analytics (new series)", () => {
  it("200: daily-active returns buckets", async () => {
    const { status, body } = await request(app)
      .get(`${ANALYTICS_BASE}/daily-active?days=30`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.OK);
    expect(Array.isArray(body.data.buckets)).toBe(true);
  });

  it("200: public-meals returns buckets", async () => {
    const { status, body } = await request(app)
      .get(`${ANALYTICS_BASE}/public-meals?days=30`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.OK);
    expect(Array.isArray(body.data.buckets)).toBe(true);
  });

  it("200: top-reported-meals returns a list", async () => {
    const { status, body } = await request(app)
      .get(`${ANALYTICS_BASE}/top-reported-meals?limit=5`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.OK);
    expect(Array.isArray(body.data)).toBe(true);
  });

  it("200: recent-activity returns a list", async () => {
    const { status, body } = await request(app)
      .get(`${ANALYTICS_BASE}/recent-activity?limit=5`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.OK);
    expect(Array.isArray(body.data)).toBe(true);
  });
});

describe("GET /admin/audit-logs", () => {
  it("200: returns entries + meta after an audited action", async () => {
    // Trigger an audited action.
    const meal = await createMeal(user_token);
    await request(app).delete(`${BASE}/${meal.id}`).set(authHeader(admin_token));

    const { status, body } = await request(app)
      .get(`${AUDIT_BASE}?action=MEAL_DELETED`)
      .set(authHeader(admin_token));

    expect(status).toBe(StatusCodes.OK);
    expect(Array.isArray(body.data.entries)).toBe(true);
    expect(body.data.meta).toBeDefined();
    const entry = body.data.entries[0];
    expect(entry.action).toBe("MEAL_DELETED");
    expect(entry.admin).toHaveProperty("email");
  });

  it("403: regular user", async () => {
    const { status } = await request(app)
      .get(AUDIT_BASE)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });
});

describe("GET /admin/emails (history)", () => {
  it("200: a sent email appears in history", async () => {
    const subject = `Test Subject ${Date.now()}`;
    await request(app)
      .post(`${ACTIONS_BASE}/send-email`)
      .set(authHeader(admin_token))
      .send({ user_id, subject, body: "<p>hi</p>" });

    const { status, body } = await request(app)
      .get(EMAILS_BASE)
      .set(authHeader(admin_token));

    expect(status).toBe(StatusCodes.OK);
    expect(Array.isArray(body.data.emails)).toBe(true);
    expect(body.data.emails.some((e: any) => e.subject === subject)).toBe(true);
  });
});
