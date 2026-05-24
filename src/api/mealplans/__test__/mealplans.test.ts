import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import request from "supertest";
import { StatusCodes } from "http-status-codes";
import { AccountStatus } from "@prisma/client";
import { app } from "../../../app";
import { db } from "../../../lib/db";

const BASE = "/api/meal-plans";
const AUTH_BASE = "/api/auth";

const USER = { email: "user@app.com", password: "User@123456" };

async function login(credentials: { email: string; password: string }) {
  const { body } = await request(app)
    .post(`${AUTH_BASE}/login`)
    .send(credentials);
  return body.data as { access_token: string };
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

// ─── Shared state ─────────────────────────────────────────────────────────────

let user_token: string;
let user_id: string;
let other_user_token: string;
let other_user_id: string;
let public_meal_id: string;
let private_meal_id: string;
let ingredient_type_id: string;

const other_email = `plan-other-${Date.now()}@test.com`;
const other_password = "Other@123456";

// Far-future dates so tests don't collide with real data
const START = "2099-06-01";
const END   = "2099-06-07";
const IN_RANGE    = "2099-06-03";
const BEFORE_RANGE = "2099-05-31";
const AFTER_RANGE  = "2099-06-08";

// ─── Setup / Teardown ─────────────────────────────────────────────────────────

beforeAll(async () => {
  const [userAuth] = await Promise.all([login(USER)]);
  user_token = userAuth.access_token;

  const user = await db.user.findUnique({ where: { email: USER.email } });
  user_id = user!.id;

  const hashed = await Bun.password.hash(other_password);
  const other = await db.user.create({
    data: { email: other_email, hashed_password: hashed, account_status: AccountStatus.ACTIVE },
  });
  other_user_id = other.id;
  const otherAuth = await login({ email: other_email, password: other_password });
  other_user_token = otherAuth.access_token;

  const ing_type = await db.ingredientType.findFirst();
  ingredient_type_id = ing_type!.id;

  // A public approved meal (visible to all users in suggestions)
  const pub = await db.meal.create({
    data: {
      name: `PlanTestMeal-Public-${Date.now()}`,
      type: "BREAKFAST",
      protein_grams: 20,
      carb_grams: 40,
      fat_grams: 8,
      serving_size: 200,
      serving_unit: "g",
      estimated_time_to_prepare_min: 10,
      is_public: true,
      is_approved: true,
      created_by: user_id,
    },
  });
  public_meal_id = pub.id;

  // A private meal owned by the test user (not public)
  const priv = await db.meal.create({
    data: {
      name: `PlanTestMeal-Private-${Date.now()}`,
      type: "LUNCH",
      protein_grams: 35,
      carb_grams: 45,
      fat_grams: 12,
      serving_size: 300,
      serving_unit: "g",
      estimated_time_to_prepare_min: 20,
      is_public: false,
      is_approved: false,
      created_by: user_id,
    },
  });
  private_meal_id = priv.id;
});

afterAll(async () => {
  // Clean up all plans created during tests
  await db.mealPlan.deleteMany({ where: { user_id: { in: [user_id, other_user_id] } } });
  await db.meal.deleteMany({ where: { id: { in: [public_meal_id, private_meal_id] } } });
  await db.user.deleteMany({ where: { email: other_email } });
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function createPlan(
  token: string,
  overrides: object = {},
): Promise<{ id: string; start_date: string; end_date: string }> {
  const { body } = await request(app)
    .post(BASE)
    .set(auth(token))
    .send({ start_date: START, end_date: END, description: "Test plan", ...overrides });
  return body.data;
}

async function addEntry(
  token: string,
  plan_id: string,
  overrides: object = {},
): Promise<{ id: string }> {
  const { body } = await request(app)
    .post(`${BASE}/${plan_id}/meals`)
    .set(auth(token))
    .send({ meal_id: public_meal_id, planned_date: IN_RANGE, meal_type: "BREAKFAST", ...overrides });
  return body.data;
}

const FAKE_CUID = "cm000000000000000000000000";

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/meal-plans
// ─────────────────────────────────────────────────────────────────────────────

describe("POST /meal-plans", () => {
  it("201: creates plan with full fields", async () => {
    const { status, body } = await request(app)
      .post(BASE)
      .set(auth(user_token))
      .send({ start_date: START, end_date: END, description: "My week" });

    expect(status).toBe(StatusCodes.CREATED);
    expect(body.success).toBeTrue();
    expect(body.data.id).toBeDefined();
    expect(body.data.description).toBe("My week");
    expect(body.data.start_date).toContain("2099-06-01");
    expect(body.data.end_date).toContain("2099-06-07");
  });

  it("201: description is optional", async () => {
    const { status, body } = await request(app)
      .post(BASE)
      .set(auth(user_token))
      .send({ start_date: START, end_date: END });

    expect(status).toBe(StatusCodes.CREATED);
    expect(body.data.description == null || body.data.description === undefined).toBeTrue();
  });

  it("201: single-day plan (start == end) is valid", async () => {
    const { status } = await request(app)
      .post(BASE)
      .set(auth(user_token))
      .send({ start_date: START, end_date: START });

    expect(status).toBe(StatusCodes.CREATED);
  });

  it("400: missing start_date", async () => {
    const { status } = await request(app)
      .post(BASE)
      .set(auth(user_token))
      .send({ end_date: END });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: missing end_date", async () => {
    const { status } = await request(app)
      .post(BASE)
      .set(auth(user_token))
      .send({ start_date: START });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: start_date after end_date", async () => {
    const { status } = await request(app)
      .post(BASE)
      .set(auth(user_token))
      .send({ start_date: END, end_date: START });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: invalid date format for start_date", async () => {
    const { status } = await request(app)
      .post(BASE)
      .set(auth(user_token))
      .send({ start_date: "not-a-date", end_date: END });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: impossible date (month 13) is rejected", async () => {
    const { status } = await request(app)
      .post(BASE)
      .set(auth(user_token))
      .send({ start_date: "2099-13-01", end_date: END });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: description exceeding 200 chars is rejected", async () => {
    const { status } = await request(app)
      .post(BASE)
      .set(auth(user_token))
      .send({ start_date: START, end_date: END, description: "x".repeat(201) });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: missing token", async () => {
    const { status } = await request(app)
      .post(BASE)
      .send({ start_date: START, end_date: END });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/meal-plans
// ─────────────────────────────────────────────────────────────────────────────

describe("GET /meal-plans", () => {
  beforeAll(async () => {
    await createPlan(user_token, { description: "List test plan" });
  });

  it("200: returns paginated list", async () => {
    const { status, body } = await request(app)
      .get(BASE)
      .set(auth(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.data.data).toBeArray();
    expect(body.data.meta.total).toBeGreaterThan(0);
    expect(body.data.meta.page).toBe(1);
    expect(body.data.meta.limit).toBe(10);
    expect(body.data.meta.total_pages).toBeGreaterThanOrEqual(1);
  });

  it("200: each plan has meal_count field", async () => {
    const { body } = await request(app).get(BASE).set(auth(user_token));
    const plans = body.data.data as any[];
    for (const p of plans) {
      expect(typeof p.meal_count).toBe("number");
    }
  });

  it("200: returns empty list for brand-new other user", async () => {
    const fresh_email = `plan-fresh-${Date.now()}@test.com`;
    const hashed = await Bun.password.hash("Fresh@123456");
    await db.user.create({
      data: { email: fresh_email, hashed_password: hashed, account_status: AccountStatus.ACTIVE },
    });
    const freshAuth = await login({ email: fresh_email, password: "Fresh@123456" });

    const { body } = await request(app).get(BASE).set(auth(freshAuth.access_token));
    expect(body.data.data).toBeArrayOfSize(0);
    expect(body.data.meta.total).toBe(0);

    await db.user.deleteMany({ where: { email: fresh_email } });
  });

  it("200: custom page and limit applied", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}?page=1&limit=2`)
      .set(auth(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.meta.limit).toBe(2);
    expect(body.data.data.length).toBeLessThanOrEqual(2);
  });

  it("200: users only see their own plans", async () => {
    const { body } = await request(app).get(BASE).set(auth(other_user_token));
    const plans = body.data.data as any[];
    for (const p of plans) {
      // other_user should only see their own plans (none were created for them)
      expect(p.user_id).toBeUndefined(); // user_id is not exposed in response
    }
    expect(plans.length).toBe(0);
  });

  it("400: page=0 is rejected", async () => {
    const { status } = await request(app).get(`${BASE}?page=0`).set(auth(user_token));
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: limit > 100 is rejected", async () => {
    const { status } = await request(app).get(`${BASE}?limit=101`).set(auth(user_token));
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: missing token", async () => {
    const { status } = await request(app).get(BASE);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/meal-plans/:planId
// ─────────────────────────────────────────────────────────────────────────────

describe("GET /meal-plans/:planId", () => {
  let plan_id: string;

  beforeAll(async () => {
    const plan = await createPlan(user_token, { description: "Get by ID test" });
    plan_id = plan.id;
    await addEntry(user_token, plan_id);
  });

  it("200: returns plan with nested meal entries", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/${plan_id}`)
      .set(auth(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.id).toBe(plan_id);
    expect(body.data.meals).toBeArray();
    expect(body.data.meals.length).toBeGreaterThan(0);
    const entry = body.data.meals[0];
    expect(entry.planned_date).toBeDefined();
    expect(entry.meal_type).toBeDefined();
    expect(entry.meal).toBeDefined();
    expect(entry.meal.id).toBeDefined();
    expect(entry.meal.name).toBeDefined();
  });

  it("200: user_id is not exposed in the response", async () => {
    const { body } = await request(app).get(`${BASE}/${plan_id}`).set(auth(user_token));
    expect(body.data.user_id).toBeUndefined();
  });

  it("404: non-existent plan id", async () => {
    const { status } = await request(app)
      .get(`${BASE}/${FAKE_CUID}`)
      .set(auth(user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: other user cannot access this plan", async () => {
    const { status } = await request(app)
      .get(`${BASE}/${plan_id}`)
      .set(auth(other_user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("400: invalid cuid format", async () => {
    const { status } = await request(app)
      .get(`${BASE}/not-a-valid-id`)
      .set(auth(user_token));

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: missing token", async () => {
    const { status } = await request(app).get(`${BASE}/${plan_id}`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PATCH /api/meal-plans/:planId
// ─────────────────────────────────────────────────────────────────────────────

describe("PATCH /meal-plans/:planId", () => {
  let plan_id: string;

  beforeAll(async () => {
    const plan = await createPlan(user_token, { description: "To be updated" });
    plan_id = plan.id;
  });

  it("200: updates description", async () => {
    const { status, body } = await request(app)
      .patch(`${BASE}/${plan_id}`)
      .set(auth(user_token))
      .send({ description: "Updated!" });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.description).toBe("Updated!");
  });

  it("200: widens date range", async () => {
    const { status, body } = await request(app)
      .patch(`${BASE}/${plan_id}`)
      .set(auth(user_token))
      .send({ start_date: "2099-05-25", end_date: "2099-06-14" });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.start_date).toContain("2099-05-25");
    expect(body.data.end_date).toContain("2099-06-14");
  });

  it("400: cannot shrink range when entries fall outside", async () => {
    // Add an entry on IN_RANGE (2099-06-03), then try to shrink the plan to exclude it
    const narrow_plan = await createPlan(user_token, { start_date: "2099-07-01", end_date: "2099-07-07" });
    await addEntry(user_token, narrow_plan.id, { planned_date: "2099-07-05" });

    const { status } = await request(app)
      .patch(`${BASE}/${narrow_plan.id}`)
      .set(auth(user_token))
      .send({ start_date: "2099-07-06", end_date: "2099-07-07" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: new start_date after new end_date", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/${plan_id}`)
      .set(auth(user_token))
      .send({ start_date: "2099-12-31", end_date: "2099-01-01" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("404: plan not found", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/${FAKE_CUID}`)
      .set(auth(user_token))
      .send({ description: "x" });

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: other user cannot update this plan", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/${plan_id}`)
      .set(auth(other_user_token))
      .send({ description: "hijack" });

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("401: missing token", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/${plan_id}`)
      .send({ description: "x" });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/meal-plans/:planId
// ─────────────────────────────────────────────────────────────────────────────

describe("DELETE /meal-plans/:planId", () => {
  it("200: deletes the plan", async () => {
    const plan = await createPlan(user_token, { description: "To delete" });
    const { status } = await request(app)
      .delete(`${BASE}/${plan.id}`)
      .set(auth(user_token));

    expect(status).toBe(StatusCodes.OK);
  });

  it("404: deleted plan is no longer accessible", async () => {
    const plan = await createPlan(user_token);
    await request(app).delete(`${BASE}/${plan.id}`).set(auth(user_token));

    const { status } = await request(app)
      .get(`${BASE}/${plan.id}`)
      .set(auth(user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("200: deleting plan cascades to meal entries", async () => {
    const plan = await createPlan(user_token);
    await addEntry(user_token, plan.id);
    await request(app).delete(`${BASE}/${plan.id}`).set(auth(user_token));

    const remaining = await db.mealPlanMeal.count({ where: { meal_plan_id: plan.id } });
    expect(remaining).toBe(0);
  });

  it("404: non-existent plan id", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${FAKE_CUID}`)
      .set(auth(user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: other user cannot delete this plan", async () => {
    const plan = await createPlan(user_token);
    const { status } = await request(app)
      .delete(`${BASE}/${plan.id}`)
      .set(auth(other_user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("401: missing token", async () => {
    const plan = await createPlan(user_token);
    const { status } = await request(app).delete(`${BASE}/${plan.id}`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/meal-plans/:planId/meals
// ─────────────────────────────────────────────────────────────────────────────

describe("POST /meal-plans/:planId/meals", () => {
  let plan_id: string;

  beforeAll(async () => {
    const plan = await createPlan(user_token);
    plan_id = plan.id;
  });

  it("201: adds a BREAKFAST entry", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/${plan_id}/meals`)
      .set(auth(user_token))
      .send({ meal_id: public_meal_id, planned_date: IN_RANGE, meal_type: "BREAKFAST" });

    expect(status).toBe(StatusCodes.CREATED);
    expect(body.data.id).toBeDefined();
    expect(body.data.meal_type).toBe("BREAKFAST");
    expect(body.data.meal.id).toBe(public_meal_id);
  });

  it("201: adds a private meal owned by the user", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/${plan_id}/meals`)
      .set(auth(user_token))
      .send({ meal_id: private_meal_id, planned_date: IN_RANGE, meal_type: "LUNCH" });

    expect(status).toBe(StatusCodes.CREATED);
    expect(body.data.meal.id).toBe(private_meal_id);
  });

  it("201: can add multiple entries on the same date with different meal types", async () => {
    const r1 = await request(app)
      .post(`${BASE}/${plan_id}/meals`)
      .set(auth(user_token))
      .send({ meal_id: public_meal_id, planned_date: IN_RANGE, meal_type: "DINNER" });
    const r2 = await request(app)
      .post(`${BASE}/${plan_id}/meals`)
      .set(auth(user_token))
      .send({ meal_id: public_meal_id, planned_date: IN_RANGE, meal_type: "SNACK" });

    expect(r1.status).toBe(StatusCodes.CREATED);
    expect(r2.status).toBe(StatusCodes.CREATED);
  });

  it("201: entry on the first day of the plan is valid", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${plan_id}/meals`)
      .set(auth(user_token))
      .send({ meal_id: public_meal_id, planned_date: START, meal_type: "BREAKFAST" });

    expect(status).toBe(StatusCodes.CREATED);
  });

  it("201: entry on the last day of the plan is valid", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${plan_id}/meals`)
      .set(auth(user_token))
      .send({ meal_id: public_meal_id, planned_date: END, meal_type: "BREAKFAST" });

    expect(status).toBe(StatusCodes.CREATED);
  });

  it("400: planned_date before plan start", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${plan_id}/meals`)
      .set(auth(user_token))
      .send({ meal_id: public_meal_id, planned_date: BEFORE_RANGE, meal_type: "LUNCH" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: planned_date after plan end", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${plan_id}/meals`)
      .set(auth(user_token))
      .send({ meal_id: public_meal_id, planned_date: AFTER_RANGE, meal_type: "LUNCH" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: invalid date format for planned_date", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${plan_id}/meals`)
      .set(auth(user_token))
      .send({ meal_id: public_meal_id, planned_date: "not-a-date", meal_type: "LUNCH" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: invalid meal_type", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${plan_id}/meals`)
      .set(auth(user_token))
      .send({ meal_id: public_meal_id, planned_date: IN_RANGE, meal_type: "BRUNCH" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: missing meal_id", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${plan_id}/meals`)
      .set(auth(user_token))
      .send({ planned_date: IN_RANGE, meal_type: "LUNCH" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: meal_id is not a valid cuid", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${plan_id}/meals`)
      .set(auth(user_token))
      .send({ meal_id: "not-a-cuid", planned_date: IN_RANGE, meal_type: "LUNCH" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("404: meal_id does not exist", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${plan_id}/meals`)
      .set(auth(user_token))
      .send({ meal_id: FAKE_CUID, planned_date: IN_RANGE, meal_type: "LUNCH" });

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: plan not found", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${FAKE_CUID}/meals`)
      .set(auth(user_token))
      .send({ meal_id: public_meal_id, planned_date: IN_RANGE, meal_type: "BREAKFAST" });

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: other user cannot add to this plan", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${plan_id}/meals`)
      .set(auth(other_user_token))
      .send({ meal_id: public_meal_id, planned_date: IN_RANGE, meal_type: "BREAKFAST" });

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("401: missing token", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${plan_id}/meals`)
      .send({ meal_id: public_meal_id, planned_date: IN_RANGE, meal_type: "BREAKFAST" });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// PATCH /api/meal-plans/:planId/meals/:entryId
// ─────────────────────────────────────────────────────────────────────────────

describe("PATCH /meal-plans/:planId/meals/:entryId", () => {
  let plan_id: string;
  let entry_id: string;

  beforeAll(async () => {
    const plan = await createPlan(user_token);
    plan_id = plan.id;
    const entry = await addEntry(user_token, plan_id, { meal_type: "BREAKFAST" });
    entry_id = entry.id;
  });

  it("200: updates meal_type", async () => {
    const { status, body } = await request(app)
      .patch(`${BASE}/${plan_id}/meals/${entry_id}`)
      .set(auth(user_token))
      .send({ meal_type: "DINNER" });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.meal_type).toBe("DINNER");
  });

  it("200: updates planned_date to another day within range", async () => {
    const { status, body } = await request(app)
      .patch(`${BASE}/${plan_id}/meals/${entry_id}`)
      .set(auth(user_token))
      .send({ planned_date: "2099-06-05" });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.planned_date).toContain("2099-06-05");
  });

  it("200: updates both fields at once", async () => {
    const { status, body } = await request(app)
      .patch(`${BASE}/${plan_id}/meals/${entry_id}`)
      .set(auth(user_token))
      .send({ planned_date: IN_RANGE, meal_type: "SNACK" });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.meal_type).toBe("SNACK");
    expect(body.data.planned_date).toContain(IN_RANGE);
  });

  it("400: new planned_date before plan start", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/${plan_id}/meals/${entry_id}`)
      .set(auth(user_token))
      .send({ planned_date: BEFORE_RANGE });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: new planned_date after plan end", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/${plan_id}/meals/${entry_id}`)
      .set(auth(user_token))
      .send({ planned_date: AFTER_RANGE });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: empty body (no fields provided)", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/${plan_id}/meals/${entry_id}`)
      .set(auth(user_token))
      .send({});

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: invalid meal_type value", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/${plan_id}/meals/${entry_id}`)
      .set(auth(user_token))
      .send({ meal_type: "ELEVENSES" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("404: entry not found", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/${plan_id}/meals/${FAKE_CUID}`)
      .set(auth(user_token))
      .send({ meal_type: "LUNCH" });

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: entry belongs to a different plan", async () => {
    const other_plan = await createPlan(user_token);
    const { status } = await request(app)
      .patch(`${BASE}/${other_plan.id}/meals/${entry_id}`)
      .set(auth(user_token))
      .send({ meal_type: "LUNCH" });

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: other user cannot update this entry", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/${plan_id}/meals/${entry_id}`)
      .set(auth(other_user_token))
      .send({ meal_type: "LUNCH" });

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("401: missing token", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/${plan_id}/meals/${entry_id}`)
      .send({ meal_type: "LUNCH" });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/meal-plans/:planId/meals/:entryId
// ─────────────────────────────────────────────────────────────────────────────

describe("DELETE /meal-plans/:planId/meals/:entryId", () => {
  let plan_id: string;

  beforeAll(async () => {
    const plan = await createPlan(user_token);
    plan_id = plan.id;
  });

  it("200: removes the entry", async () => {
    const entry = await addEntry(user_token, plan_id);
    const { status } = await request(app)
      .delete(`${BASE}/${plan_id}/meals/${entry.id}`)
      .set(auth(user_token));

    expect(status).toBe(StatusCodes.OK);
  });

  it("404: removed entry is gone", async () => {
    const entry = await addEntry(user_token, plan_id);
    await request(app).delete(`${BASE}/${plan_id}/meals/${entry.id}`).set(auth(user_token));

    const db_entry = await db.mealPlanMeal.findUnique({ where: { id: entry.id } });
    expect(db_entry).toBeNull();
  });

  it("404: non-existent entry id", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${plan_id}/meals/${FAKE_CUID}`)
      .set(auth(user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: entry belongs to a different plan", async () => {
    const other_plan = await createPlan(user_token);
    const entry = await addEntry(user_token, other_plan.id);

    const { status } = await request(app)
      .delete(`${BASE}/${plan_id}/meals/${entry.id}`)
      .set(auth(user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: other user cannot delete this entry", async () => {
    const entry = await addEntry(user_token, plan_id);
    const { status } = await request(app)
      .delete(`${BASE}/${plan_id}/meals/${entry.id}`)
      .set(auth(other_user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("401: missing token", async () => {
    const entry = await addEntry(user_token, plan_id);
    const { status } = await request(app)
      .delete(`${BASE}/${plan_id}/meals/${entry.id}`);

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/meal-plans/:planId/suggest
// ─────────────────────────────────────────────────────────────────────────────

describe("GET /meal-plans/:planId/suggest", () => {
  let plan_id: string;

  beforeAll(async () => {
    const plan = await createPlan(user_token);
    plan_id = plan.id;
  });

  it("200: returns suggestions grouped by date and meal_type", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/${plan_id}/suggest`)
      .set(auth(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();

    const data = body.data as Record<string, Record<string, any[]>>;
    const dates = Object.keys(data);
    expect(dates.length).toBeGreaterThan(0);

    // Each date key is a valid YYYY-MM-DD
    for (const date of dates) {
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const slots = data[date];
      for (const slot_meals of Object.values(slots)) {
        expect(slot_meals).toBeArray();
        // Each suggestion has the expected meal fields
        for (const m of slot_meals) {
          expect(m.id).toBeDefined();
          expect(m.name).toBeDefined();
          expect(m.calories).toBeNumber();
        }
      }
    }
  });

  it("200: returns at most 3 suggestions per slot", async () => {
    const { body } = await request(app)
      .get(`${BASE}/${plan_id}/suggest`)
      .set(auth(user_token));

    const data = body.data as Record<string, Record<string, any[]>>;
    for (const slots of Object.values(data)) {
      for (const suggestions of Object.values(slots)) {
        expect(suggestions.length).toBeLessThanOrEqual(3);
      }
    }
  });

  it("200: already-filled slots are not suggested", async () => {
    const plan = await createPlan(user_token, { start_date: "2099-08-01", end_date: "2099-08-01" });
    // Fill BREAKFAST on the only day
    await addEntry(user_token, plan.id, { planned_date: "2099-08-01", meal_type: "BREAKFAST" });

    const { body } = await request(app)
      .get(`${BASE}/${plan.id}/suggest`)
      .set(auth(user_token));

    const day = body.data["2099-08-01"] as Record<string, any[]> | undefined;
    if (day) {
      expect(day["BREAKFAST"]).toBeUndefined();
    }
    // Plan has no empty slots if all four meal types are filled, so data could be empty too
  });

  it("200: fully filled plan returns empty suggestions", async () => {
    const plan = await createPlan(user_token, { start_date: "2099-09-01", end_date: "2099-09-01" });
    for (const mt of ["BREAKFAST", "LUNCH", "DINNER", "SNACK"]) {
      await addEntry(user_token, plan.id, { planned_date: "2099-09-01", meal_type: mt });
    }

    const { status, body } = await request(app)
      .get(`${BASE}/${plan.id}/suggest`)
      .set(auth(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(Object.keys(body.data).length).toBe(0);
  });

  it("200: respects user disliked ingredients", async () => {
    // Create an ingredient and a meal that uses it, mark ingredient as disliked
    const ing_type = await db.ingredientType.findFirst();
    const disliked_ing = await db.ingredient.create({
      data: {
        name: `PlanSuggestDisliked-${Date.now()}`,
        protein_per_100g: 5,
        fat_per_100g: 5,
        carbs_per_100g: 5,
        calories_per_100g: 85,
        ingredient_type_id: ing_type!.id,
        base_unit_weight: 100,
      },
    });
    const disliked_meal = await db.meal.create({
      data: {
        name: `PlanSuggestMeal-Disliked-${Date.now()}`,
        type: "DINNER",
        protein_grams: 10,
        carb_grams: 10,
        fat_grams: 5,
        serving_size: 200,
        serving_unit: "g",
        estimated_time_to_prepare_min: 15,
        is_public: true,
        is_approved: true,
        created_by: user_id,
        ingredients: {
          create: {
            ingredient_id: disliked_ing.id,
            quantity: 100,
            unit: "g",
            calories_contribution: 85,
            protein_contribution: 5,
            carb_contribution: 10,
            fat_contribution: 5,
          },
        },
      },
    });

    await db.userIngredientPreference.upsert({
      where: { user_id_ingredient_id: { user_id, ingredient_id: disliked_ing.id } },
      create: { user_id, ingredient_id: disliked_ing.id, is_disliked: true },
      update: { is_disliked: true },
    });

    const { body } = await request(app)
      .get(`${BASE}/${plan_id}/suggest`)
      .set(auth(user_token));

    const all_suggested_ids: string[] = [];
    for (const slots of Object.values(body.data as Record<string, Record<string, any[]>>)) {
      for (const meals of Object.values(slots)) {
        all_suggested_ids.push(...(meals as any[]).map((m) => m.id));
      }
    }
    expect(all_suggested_ids).not.toContain(disliked_meal.id);

    // Cleanup
    await db.userIngredientPreference.deleteMany({
      where: { user_id, ingredient_id: disliked_ing.id },
    });
    await db.meal.delete({ where: { id: disliked_meal.id } });
    await db.ingredient.delete({ where: { id: disliked_ing.id } });
  });

  it("404: plan not found", async () => {
    const { status } = await request(app)
      .get(`${BASE}/${FAKE_CUID}/suggest`)
      .set(auth(user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: other user cannot see suggestions for this plan", async () => {
    const { status } = await request(app)
      .get(`${BASE}/${plan_id}/suggest`)
      .set(auth(other_user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("400: invalid plan id format", async () => {
    const { status } = await request(app)
      .get(`${BASE}/not-a-cuid/suggest`)
      .set(auth(user_token));

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: missing token", async () => {
    const { status } = await request(app).get(`${BASE}/${plan_id}/suggest`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});
