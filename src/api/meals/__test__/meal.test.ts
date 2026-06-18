import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import request from "supertest";
import { StatusCodes } from "http-status-codes";
import { AccountStatus, Role } from "../../../models/enums";
import { app } from "../../../app";
import { db } from "../../../lib/db";
import { env } from "../../../config/env";

const BASE = "/api/meals";
const ADMIN_BASE = "/api/admin/meals";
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
  name: "Test Meal",
  type: "LUNCH",
  protein_grams: 30,
  carb_grams: 50,
  fat_grams: 10,
  serving_size: 300,
  serving_unit: "g",
  estimated_time_to_prepare_min: 20,
};

// --- Setup --------------------------------------------------------------------

let admin_token: string;
let user_token: string;
let other_user_token: string;
let other_user_id: string;

const other_email = `meal-other-${Date.now()}@test.com`;
const other_password = "Other@123456";

beforeAll(async () => {
  const [adminAuth, userAuth] = await Promise.all([login(ADMIN), login(USER)]);
  admin_token = adminAuth.access_token;
  user_token = userAuth.access_token;

  const hashed = await Bun.password.hash(other_password);
  const other = await db.user.create({
    data: {
      email: other_email,
      hashed_password: hashed,
      account_status: AccountStatus.ACTIVE,
    },
  });
  other_user_id = other.id;
  const otherAuth = await login({
    email: other_email,
    password: other_password,
  });
  other_user_token = otherAuth.access_token;
});

afterAll(async () => {
  await db.user.deleteMany({ where: { email: other_email } });
});

// --- Helpers ------------------------------------------------------------------

async function createMeal(token: string, overrides: object = {}) {
  const { body } = await request(app)
    .post(BASE)
    .set(authHeader(token))
    .send({ ...MEAL_PAYLOAD, ...overrides });
  return body.data as {
    id: string;
    visibility: { is_public: boolean; is_approved: boolean } | null;
  };
}

async function approveMeal(
  meal_id: string,
  is_public = true,
  is_approved = true,
) {
  return request(app)
    .patch(`${ADMIN_BASE}/${meal_id}/approve`)
    .set(authHeader(admin_token))
    .send({ is_public, is_approved });
}

async function makePublicApproved(token: string) {
  const meal = await createMeal(token);
  // Admin approves + sets public
  await request(app)
    .put(`${BASE}/${meal.id}`)
    .set(authHeader(admin_token))
    .send({ is_public: true });
  await approveMeal(meal.id, true);
  return meal.id;
}

// --- GET / --------------------------------------------------------------------

describe("GET /meals", () => {
  let public_meal_id: string;
  let private_meal_id: string;

  beforeAll(async () => {
    public_meal_id = await makePublicApproved(user_token);
    const m = await createMeal(user_token, { name: "Private Meal" });
    private_meal_id = m.id;
  });

  afterAll(async () => {
    await db.meal.deleteMany({
      where: { id: { in: [public_meal_id, private_meal_id] } },
    });
  });

  it("200: unauthenticated sees public+approved meals", async () => {
    const { status, body } = await request(app).get(BASE);
    expect(status).toBe(StatusCodes.OK);
    const ids = body.data.meals.map((m: any) => m.id);
    expect(ids).toContain(public_meal_id);
  });

  it("200: unauthenticated does not see private meals", async () => {
    const { body } = await request(app).get(BASE);
    const ids = body.data.meals.map((m: any) => m.id);
    expect(ids).not.toContain(private_meal_id);
  });

  it("200: owner sees their own private meals in listing", async () => {
    const { body } = await request(app).get(BASE).set(authHeader(user_token));
    const ids = body.data.meals.map((m: any) => m.id);
    expect(ids).toContain(private_meal_id);
  });

  it("200: other user does not see someone else's private meal", async () => {
    const { body } = await request(app)
      .get(BASE)
      .set(authHeader(other_user_token));
    const ids = body.data.meals.map((m: any) => m.id);
    expect(ids).not.toContain(private_meal_id);
  });
});

// --- POST / -------------------------------------------------------------------

describe("POST /meals", () => {
  const created_ids: string[] = [];

  afterAll(async () => {
    if (created_ids.length)
      await db.meal.deleteMany({ where: { id: { in: created_ids } } });
  });

  it("401: unauthenticated cannot create", async () => {
    const { status } = await request(app).post(BASE).send(MEAL_PAYLOAD);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("201: regular user creates a private meal", async () => {
    const { status, body } = await request(app)
      .post(BASE)
      .set(authHeader(user_token))
      .send(MEAL_PAYLOAD);
    expect(status).toBe(StatusCodes.CREATED);
    expect(body.data.visibility?.is_public).toBe(false);
    expect(body.data.visibility?.is_approved).toBe(false);
    created_ids.push(body.data.id);
  });

  it("201: admin creates an auto-approved public meal", async () => {
    const { status, body } = await request(app)
      .post(BASE)
      .set(authHeader(admin_token))
      .send(MEAL_PAYLOAD);
    expect(status).toBe(StatusCodes.CREATED);
    expect(body.data.visibility?.is_approved).toBe(true);
    created_ids.push(body.data.id);
  });

  it("400: missing required fields", async () => {
    const { status } = await request(app)
      .post(BASE)
      .set(authHeader(user_token))
      .send({ name: "Incomplete" });
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });
});

// --- GET /:meal_id ------------------------------------------------------------

describe("GET /meals/:meal_id", () => {
  let public_meal_id: string;
  let private_meal_id: string;

  beforeAll(async () => {
    public_meal_id = await makePublicApproved(user_token);
    const m = await createMeal(user_token, { name: "Private" });
    private_meal_id = m.id;
  });

  afterAll(async () => {
    await db.meal.deleteMany({
      where: { id: { in: [public_meal_id, private_meal_id] } },
    });
  });

  it("200: public+approved meal visible to unauthenticated", async () => {
    const { status } = await request(app).get(`${BASE}/${public_meal_id}`);
    expect(status).toBe(StatusCodes.OK);
  });

  it("403: private meal forbidden to unauthenticated", async () => {
    const { status } = await request(app).get(`${BASE}/${private_meal_id}`);
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("200: private meal visible to owner", async () => {
    const { status } = await request(app)
      .get(`${BASE}/${private_meal_id}`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.OK);
  });

  it("403: private meal forbidden to other user", async () => {
    const { status } = await request(app)
      .get(`${BASE}/${private_meal_id}`)
      .set(authHeader(other_user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("200: private meal visible to admin", async () => {
    const { status } = await request(app)
      .get(`${BASE}/${private_meal_id}`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.OK);
  });

  it("404: non-existent meal returns 404", async () => {
    const { status } = await request(app)
      .get(`${BASE}/clxxxxxxxxxxxxxxxxxxxxxxxxx`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });
});

// --- PUT /:meal_id ------------------------------------------------------------

describe("PUT /meals/:meal_id - permissions", () => {
  let private_meal_id: string;
  let public_approved_meal_id: string;

  beforeAll(async () => {
    const m = await createMeal(user_token, { name: "Editable" });
    private_meal_id = m.id;
    public_approved_meal_id = await makePublicApproved(user_token);
  });

  afterAll(async () => {
    await db.meal.deleteMany({
      where: { id: { in: [private_meal_id, public_approved_meal_id] } },
    });
  });

  it("401: unauthenticated cannot update", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${private_meal_id}`)
      .send({ name: "Hacked" });
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("200: owner can update their own private meal", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${private_meal_id}`)
      .set(authHeader(user_token))
      .send({ name: "Updated by Owner" });
    expect(status).toBe(StatusCodes.ACCEPTED);
  });

  it("403: other user cannot update someone else's meal", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${private_meal_id}`)
      .set(authHeader(other_user_token))
      .send({ name: "Hijacked" });
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("202: admin can update any meal", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${private_meal_id}`)
      .set(authHeader(admin_token))
      .send({ name: "Admin Updated" });
    expect(status).toBe(StatusCodes.ACCEPTED);
  });

  it("403: owner cannot update a public+approved meal", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${public_approved_meal_id}`)
      .set(authHeader(user_token))
      .send({ name: "Owner Sneaking In" });
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("202: admin can update a public+approved meal", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${public_approved_meal_id}`)
      .set(authHeader(admin_token))
      .send({ name: "Admin Editing Approved" });
    expect(status).toBe(StatusCodes.ACCEPTED);
  });

  it("non-admin cannot flip is_public (field silently ignored)", async () => {
    const { status, body } = await request(app)
      .put(`${BASE}/${private_meal_id}`)
      .set(authHeader(user_token))
      .send({ is_public: true });
    expect(status).toBe(StatusCodes.ACCEPTED);
    expect(body.data.visibility?.is_public ?? false).toBe(false);
  });
});

// --- DELETE /:meal_id ---------------------------------------------------------

describe("DELETE /meals/:meal_id - permissions", () => {
  it("401: unauthenticated cannot delete", async () => {
    const m = await createMeal(user_token);
    const { status } = await request(app).delete(`${BASE}/${m.id}`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
    await db.meal.delete({ where: { id: m.id } });
  });

  it("401: other user cannot delete someone else's meal", async () => {
    const m = await createMeal(user_token);
    const { status } = await request(app)
      .delete(`${BASE}/${m.id}`)
      .set(authHeader(other_user_token));
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
    await db.meal.delete({ where: { id: m.id } });
  });

  it("202: owner can delete their own meal", async () => {
    const m = await createMeal(user_token);
    const { status } = await request(app)
      .delete(`${BASE}/${m.id}`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.ACCEPTED);
  });

  it("202: admin can delete any meal", async () => {
    const m = await createMeal(user_token);
    const { status } = await request(app)
      .delete(`${BASE}/${m.id}`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.ACCEPTED);
  });

  it("403: owner cannot delete a public+approved meal", async () => {
    const meal_id = await makePublicApproved(user_token);
    const { status } = await request(app)
      .delete(`${BASE}/${meal_id}`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
    await db.meal.delete({ where: { id: meal_id } });
  });

  it("202: admin can delete a public+approved meal", async () => {
    const meal_id = await makePublicApproved(user_token);
    const { status } = await request(app)
      .delete(`${BASE}/${meal_id}`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.ACCEPTED);
  });
});

// --- POST /:meal_id/request-public -------------------------------------------

describe("POST /meals/:meal_id/request-public", () => {
  let meal_id: string;
  let other_meal_id: string;

  beforeAll(async () => {
    const [m1, m2] = await Promise.all([
      createMeal(user_token),
      createMeal(other_user_token),
    ]);
    meal_id = m1.id;
    other_meal_id = m2.id;
  });

  afterAll(async () => {
    await db.meal.deleteMany({
      where: { id: { in: [meal_id, other_meal_id] } },
    });
  });

  it("401: unauthenticated cannot request", async () => {
    const { status } = await request(app).post(
      `${BASE}/${meal_id}/request-public`,
    );
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: non-owner cannot request public for someone else's meal", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${other_meal_id}/request-public`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("200: owner can request public — creates PENDING_ADMIN request (non-production env)", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/${meal_id}/request-public`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.OK);
    expect(body.data.status).toBe("PENDING_ADMIN");
  });

  it("400: duplicate request while PENDING_ADMIN is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${meal_id}/request-public`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: duplicate request while another PENDING_ADMIN is also rejected", async () => {
    // No-op in non-production: request is already PENDING_ADMIN from the API
    await db.mealPublicRequest.updateMany({
      where: { meal_id, status: "PENDING_ADMIN" },
      data: { status: "PENDING_ADMIN" },
    });
    const { status } = await request(app)
      .post(`${BASE}/${meal_id}/request-public`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: cannot re-request after AUTO_APPROVED (visibility is_public + is_approved)", async () => {
    // Simulate worker approval: set visibility public + approved
    await db.mealVisibility.upsert({
      where: { meal_id: other_meal_id },
      create: { meal_id: other_meal_id, is_public: true, is_approved: true },
      update: { is_public: true, is_approved: true },
    });
    const { status } = await request(app)
      .post(`${BASE}/${other_meal_id}/request-public`)
      .set(authHeader(other_user_token));
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });
});

// --- POST /:meal_id/request-public — production validation -------------------

describe("POST /meals/:meal_id/request-public — production validation", () => {
  let prod_meal_id: string;
  let tag_id: string;

  beforeAll(async () => {
    const m = await createMeal(user_token, { name: `ProdValidationMeal-${Date.now()}` });
    prod_meal_id = m.id;
    const tag = await db.tag.create({
      data: { name: `ProdTag-${Date.now()}` },
    });
    tag_id = tag.id;
  });

  afterAll(async () => {
    await db.meal.deleteMany({ where: { id: prod_meal_id } });
    await db.tag.deleteMany({ where: { id: tag_id } });
  });

  it("422: production — no image is rejected", async () => {
    const original = env.server.env_type;
    (env.server as any).env_type = "production";
    try {
      const { status } = await request(app)
        .post(`${BASE}/${prod_meal_id}/request-public`)
        .set(authHeader(user_token));
      expect(status).toBe(StatusCodes.UNPROCESSABLE_ENTITY);
    } finally {
      (env.server as any).env_type = original;
    }
  });

  it("422: production — has image but no tags is rejected", async () => {
    await db.meal.update({
      where: { id: prod_meal_id },
      data: { image_key: "photos/fake/test-key" },
    });

    const original = env.server.env_type;
    (env.server as any).env_type = "production";
    try {
      const { status } = await request(app)
        .post(`${BASE}/${prod_meal_id}/request-public`)
        .set(authHeader(user_token));
      expect(status).toBe(StatusCodes.UNPROCESSABLE_ENTITY);
    } finally {
      (env.server as any).env_type = original;
    }
  });

  it("200: production — image + tags present creates PENDING_AUTO request", async () => {
    await db.mealTag.create({
      data: { meal_id: prod_meal_id, tag_id },
    });

    const original = env.server.env_type;
    (env.server as any).env_type = "production";
    try {
      const { status, body } = await request(app)
        .post(`${BASE}/${prod_meal_id}/request-public`)
        .set(authHeader(user_token));
      expect(status).toBe(StatusCodes.OK);
      expect(body.data.status).toBe("PENDING_AUTO");
    } finally {
      (env.server as any).env_type = original;
    }
  });
});

// --- Tags (admin-only) --------------------------------------------------------

describe("Tags - admin-only CRUD", () => {
  let tag_id: string;

  afterAll(async () => {
    if (tag_id) await db.tag.deleteMany({ where: { id: tag_id } });
  });

  it("403: non-admin cannot create tag", async () => {
    const { status } = await request(app)
      .post(`${BASE}/tag`)
      .set(authHeader(user_token))
      .send({ name: "Should Fail" });
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("201: admin can create tag", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/tag`)
      .set(authHeader(admin_token))
      .send({ name: `TestTag-${Date.now()}` });
    expect(status).toBe(StatusCodes.CREATED);
    tag_id = body.data.id;
  });

  it("403: non-admin cannot update tag", async () => {
    const { status } = await request(app)
      .put(`${BASE}/tag/${tag_id}`)
      .set(authHeader(user_token))
      .send({ name: "NonAdmin Update" });
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("202: admin can update tag", async () => {
    const { status } = await request(app)
      .put(`${BASE}/tag/${tag_id}`)
      .set(authHeader(admin_token))
      .send({ name: `UpdatedTag-${Date.now()}` });
    expect(status).toBe(StatusCodes.ACCEPTED);
  });

  it("403: non-admin cannot delete tag", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/tag/${tag_id}`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("202: admin can delete tag", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/tag/${tag_id}`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.ACCEPTED);
    tag_id = ""; // already deleted
  });
});

// --- GET /history ------------------------------------------------------------

describe("GET /meals/history", () => {
  const LOG_DATE = "2099-01-15";
  let meal_id: string;
  let user_id: string;

  beforeAll(async () => {
    const user = await db.user.findUnique({ where: { email: USER.email } });
    user_id = user!.id;

    const meal = await createMeal(admin_token, {
      name: `HistoryMeal-${Date.now()}`,
    });
    meal_id = meal.id;

    await request(app)
      .post(`/api/logs/${LOG_DATE}/meals`)
      .set(authHeader(user_token))
      .send({ meal_id, meal_type: "LUNCH", portion_multiplier: 1 });
  });

  afterAll(async () => {
    await db.dailyLog.deleteMany({
      where: { user_id, date: new Date(LOG_DATE) },
    });
    await db.meal.deleteMany({ where: { id: meal_id } });
  });

  it("401: unauthenticated cannot access history", async () => {
    const { status } = await request(app).get(`${BASE}/history`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("200: authenticated user gets their history", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/history`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.OK);
    expect(body.data.history).toBeArray();
    expect(body.data.meta).toBeDefined();
  });

  it("200: logged meal appears in history with correct shape", async () => {
    const { body } = await request(app)
      .get(`${BASE}/history`)
      .set(authHeader(user_token));
    const entry = body.data.history.find((e: any) => e.meal?.id === meal_id);
    expect(entry).toBeDefined();
    expect(entry.meal_type).toBe("LUNCH");
    expect(entry.daily_log.date).toBeDefined();
  });

  it("200: other user does not see the meal in their own history", async () => {
    const { body } = await request(app)
      .get(`${BASE}/history`)
      .set(authHeader(other_user_token));
    const meal_ids = body.data.history.map((e: any) => e.meal?.id);
    expect(meal_ids).not.toContain(meal_id);
  });

  it("200: pagination meta is present and correctly shaped", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/history?page=1&limit=5`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.OK);
    const { meta } = body.data;
    expect(meta.page).toBe(1);
    expect(meta.limit).toBe(5);
    expect(typeof meta.total).toBe("number");
    expect(typeof meta.total_pages).toBe("number");
    expect(typeof meta.has_next).toBe("boolean");
    expect(typeof meta.has_prev).toBe("boolean");
  });
});

// --- Macro calculation from ingredients --------------------------------------

describe("POST /meals - macro calculation from ingredients", () => {
  let ingredient_id: string;
  const created_meal_ids: string[] = [];

  // Ingredient: protein 20g, carbs 10g, fat 5g per 100g
  // At 200g quantity → factor 2 → protein: 40, carbs: 20, fat: 10
  const QUANTITY = 200;

  beforeAll(async () => {
    const type = await db.ingredientType.findFirst();
    const ingredient = await db.ingredient.create({
      data: {
        name: `MacroTestIng-${Date.now()}`,
        protein_per_100g: 20,
        fat_per_100g: 5,
        carbs_per_100g: 10,
        calories_per_100g: 165,
        ingredient_type_id: type!.id,
      },
    });
    ingredient_id = ingredient.id;
  });

  afterAll(async () => {
    if (created_meal_ids.length)
      await db.meal.deleteMany({ where: { id: { in: created_meal_ids } } });
    await db.ingredient.delete({ where: { id: ingredient_id } });
  });

  const BASE_PAYLOAD = {
    name: "Macro Test Meal",
    type: "LUNCH",
    serving_size: 200,
    serving_unit: "g",
    estimated_time_to_prepare_min: 10,
  };

  it("201: macros only (no ingredients) stores provided values", async () => {
    const { status, body } = await request(app)
      .post(BASE)
      .set(authHeader(user_token))
      .send({
        ...BASE_PAYLOAD,
        protein_grams: 35,
        carb_grams: 45,
        fat_grams: 15,
      });
    expect(status).toBe(StatusCodes.CREATED);
    expect(body.data.protein_grams).toBe(35);
    expect(body.data.carb_grams).toBe(45);
    expect(body.data.fat_grams).toBe(15);
    created_meal_ids.push(body.data.id);
  });

  it("201: ingredients only (no macros) auto-calculates macros from contributions", async () => {
    const { status, body } = await request(app)
      .post(BASE)
      .set(authHeader(user_token))
      .send({
        ...BASE_PAYLOAD,
        ingredients: [{ ingredient_id, quantity: QUANTITY, unit: "g" }],
      });
    expect(status).toBe(StatusCodes.CREATED);
    expect(body.data.protein_grams).toBeCloseTo(40);
    expect(body.data.carb_grams).toBeCloseTo(20);
    expect(body.data.fat_grams).toBeCloseTo(10);
    created_meal_ids.push(body.data.id);
  });

  it("201: both provided — explicit macros win over calculated", async () => {
    const { status, body } = await request(app)
      .post(BASE)
      .set(authHeader(user_token))
      .send({
        ...BASE_PAYLOAD,
        protein_grams: 99,
        carb_grams: 88,
        fat_grams: 77,
        ingredients: [{ ingredient_id, quantity: QUANTITY, unit: "g" }],
      });
    expect(status).toBe(StatusCodes.CREATED);
    expect(body.data.protein_grams).toBe(99);
    expect(body.data.carb_grams).toBe(88);
    expect(body.data.fat_grams).toBe(77);
    created_meal_ids.push(body.data.id);
  });

  it("400: no macros and no ingredients fails validation", async () => {
    const { status } = await request(app)
      .post(BASE)
      .set(authHeader(user_token))
      .send(BASE_PAYLOAD);
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });
});

describe("PUT /meals/:meal_id - macro recalculation from ingredients", () => {
  let ingredient_id: string;
  let meal_id: string;

  beforeAll(async () => {
    const type = await db.ingredientType.findFirst();
    const ingredient = await db.ingredient.create({
      data: {
        name: `MacroUpdateIng-${Date.now()}`,
        protein_per_100g: 20,
        fat_per_100g: 5,
        carbs_per_100g: 10,
        calories_per_100g: 165,
        ingredient_type_id: type!.id,
      },
    });
    ingredient_id = ingredient.id;
    const m = await createMeal(user_token, {
      name: `MacroUpdateMeal-${Date.now()}`,
    });
    meal_id = m.id;
  });

  afterAll(async () => {
    await db.meal.deleteMany({ where: { id: meal_id } });
    await db.ingredient.delete({ where: { id: ingredient_id } });
  });

  it("202: updating ingredients without macros recalculates macros", async () => {
    const { status, body } = await request(app)
      .put(`${BASE}/${meal_id}`)
      .set(authHeader(user_token))
      .send({ ingredients: [{ ingredient_id, quantity: 200, unit: "g" }] });
    expect(status).toBe(StatusCodes.ACCEPTED);
    expect(body.data.protein_grams).toBeCloseTo(40);
    expect(body.data.carb_grams).toBeCloseTo(20);
    expect(body.data.fat_grams).toBeCloseTo(10);
  });

  it("202: updating with both ingredients and explicit macros keeps provided macros", async () => {
    const { status, body } = await request(app)
      .put(`${BASE}/${meal_id}`)
      .set(authHeader(user_token))
      .send({
        protein_grams: 55,
        carb_grams: 66,
        fat_grams: 77,
        ingredients: [{ ingredient_id, quantity: 200, unit: "g" }],
      });
    expect(status).toBe(StatusCodes.ACCEPTED);
    expect(body.data.protein_grams).toBe(55);
    expect(body.data.carb_grams).toBe(66);
    expect(body.data.fat_grams).toBe(77);
  });
});

// --- POST /:meal_id/photo -----------------------------------------------------

describe("POST /:meal_id/photo - adminOrCreator guard", () => {
  let meal_id: string;

  beforeAll(async () => {
    const meal = await createMeal(user_token);
    meal_id = meal.id;
  });

  afterAll(async () => {
    await db.meal.deleteMany({ where: { id: meal_id } });
  });

  it("401: unauthenticated cannot upload photo", async () => {
    const { status } = await request(app).post(`${BASE}/${meal_id}/photo`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: non-owner cannot upload photo", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${meal_id}/photo`)
      .set(authHeader(other_user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("404: nonexistent meal returns not found", async () => {
    const { status } = await request(app)
      .post(`${BASE}/clxxxxxxxxxxxxxxxxxxxxxxxxx/photo`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("400: owner passes the guard (no file → bad request)", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${meal_id}/photo`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: admin passes the guard (no file → bad request)", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${meal_id}/photo`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });
});

// --- DELETE /:meal_id/photo ---------------------------------------------------

describe("DELETE /:meal_id/photo - adminOrCreator guard", () => {
  let meal_id: string;

  beforeAll(async () => {
    const meal = await createMeal(user_token);
    meal_id = meal.id;
  });

  afterAll(async () => {
    await db.meal.deleteMany({ where: { id: meal_id } });
  });

  it("401: unauthenticated cannot delete photo", async () => {
    const { status } = await request(app).delete(`${BASE}/${meal_id}/photo`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: non-owner cannot delete photo", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${meal_id}/photo`)
      .set(authHeader(other_user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("404: nonexistent meal returns not found", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/clxxxxxxxxxxxxxxxxxxxxxxxxx/photo`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("202: owner passes the guard (no image key → still 202)", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${meal_id}/photo`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.ACCEPTED);
  });

  it("202: admin passes the guard (no image key → still 202)", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${meal_id}/photo`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.ACCEPTED);
  });
});

// --- Creator deleted ----------------------------------------------------------

describe("meal behaviour after creator is deleted", () => {
  let ephemeral_token: string;
  let ephemeral_id: string;
  let orphan_meal_id: string;
  let orphan_public_meal_id: string;

  beforeAll(async () => {
    const email = `ephemeral-meal-${Date.now()}@test.com`;
    const hashed = await Bun.password.hash("Temp@123456");
    const user = await db.user.create({
      data: {
        email,
        hashed_password: hashed,
        account_status: AccountStatus.ACTIVE,
      },
    });
    ephemeral_id = user.id;
    const auth = await login({ email, password: "Temp@123456" });
    ephemeral_token = auth.access_token;

    // Create two meals: one private, one that becomes public+approved
    const [m1, m2] = await Promise.all([
      createMeal(ephemeral_token, { name: "Orphan Private" }),
      createMeal(ephemeral_token, { name: "Orphan Public" }),
    ]);
    orphan_meal_id = m1.id;
    // Make the second one public+approved before deleting the user
    await request(app)
      .put(`${BASE}/${m2.id}`)
      .set(authHeader(admin_token))
      .send({ is_public: true });
    await approveMeal(m2.id, true);
    orphan_public_meal_id = m2.id;

    // Delete the creator — created_by becomes null (onDelete: SetNull)
    await db.user.delete({ where: { id: ephemeral_id } });
  });

  afterAll(async () => {
    await db.meal.deleteMany({
      where: { id: { in: [orphan_meal_id, orphan_public_meal_id] } },
    });
  });

  it("orphan private meal still exists in DB", async () => {
    const meal = await db.meal.findUnique({ where: { id: orphan_meal_id } });
    expect(meal).not.toBeNull();
    expect(meal!.created_by).toBeNull();
  });

  it("403: deleted user's JWT cannot update the orphan meal (user not in DB)", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${orphan_meal_id}`)
      .set(authHeader(ephemeral_token))
      .send({ name: "Ghost Edit" });
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("403: another user cannot update the orphan meal", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${orphan_meal_id}`)
      .set(authHeader(user_token))
      .send({ name: "Stolen Edit" });
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("202: admin can still update the orphan meal", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${orphan_meal_id}`)
      .set(authHeader(admin_token))
      .send({ name: "Admin Rescues Orphan" });
    expect(status).toBe(StatusCodes.ACCEPTED);
  });

  it("403: deleted user's JWT cannot delete the orphan meal", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${orphan_meal_id}`)
      .set(authHeader(ephemeral_token));
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("202: admin can delete the orphan meal", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${orphan_meal_id}`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.ACCEPTED);
    orphan_meal_id = "";
  });

  it("200: orphan public+approved meal is still publicly accessible", async () => {
    const { status } = await request(app).get(
      `${BASE}/${orphan_public_meal_id}`,
    );
    expect(status).toBe(StatusCodes.OK);
  });
});
