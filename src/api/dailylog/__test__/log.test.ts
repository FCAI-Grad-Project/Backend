import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import request from "supertest";
import { StatusCodes } from "http-status-codes";
import { AccountStatus } from "../../../models/enums";
import { app } from "../../../app";
import { db } from "../../../lib/db";

const BASE = "/api/logs";
const AUTH_BASE = "/api/auth";

const USER = { email: "user@app.com", password: "User@123456" };
const ADMIN = { email: "admin@app.com", password: "Admin@123456" };

async function login(credentials: { email: string; password: string }) {
  const { body } = await request(app)
    .post(`${AUTH_BASE}/login`)
    .send(credentials);
  return body.data as { access_token: string; refresh_token: string };
}

function authHeader(token: string) {
  return { Authorization: `Bearer ${token}` };
}

// --- Setup --------------------------------------------------------------------

let user_token: string;
let user_id: string;
let admin_token: string;
let other_user_token: string;
let other_user_id: string;
let meal_id: string;
let ingredient_id: string;

const other_email = `log-other-${Date.now()}@test.com`;
const other_password = "Other@123456";

// Fixed dates that won't interfere with real data
const TEST_DATE = "2099-03-15";
const TEST_DATE_2 = "2099-03-16";
const TEST_DATE_3 = "2099-03-17";

beforeAll(async () => {
  const [userAuth, adminAuth] = await Promise.all([
    login(USER),
    login(ADMIN),
  ]);
  user_token = userAuth.access_token;
  admin_token = adminAuth.access_token;

  const user = await db.user.findUnique({ where: { email: USER.email } });
  user_id = user!.id;

  const hashed = await Bun.password.hash(other_password);
  const other = await db.user.create({
    data: {
      email: other_email,
      hashed_password: hashed,
      account_status: AccountStatus.ACTIVE,
    },
  });
  other_user_id = other.id;
  const otherAuth = await login({ email: other_email, password: other_password });
  other_user_token = otherAuth.access_token;

  // Create a meal and ingredient for tests
  const [mealResult, typeResult] = await Promise.all([
    db.meal.create({
      data: {
        name: `LogTestMeal-${Date.now()}`,
        type: "LUNCH",
        protein_grams: 30,
        carb_grams: 50,
        fat_grams: 10,
        serving_size: 300,
        serving_unit: "g",
        estimated_time_to_prepare_min: 15,
        created_by: user_id,
        visibility: { create: { is_public: true, is_approved: true } },
      },
    }),
    db.ingredientType.findFirst(),
  ]);
  meal_id = mealResult.id;

  const ing = await db.ingredient.create({
    data: {
      name: `LogTestIng-${Date.now()}`,
      protein_per_100g: 20,
      fat_per_100g: 5,
      carbs_per_100g: 10,
      calories_per_100g: 165,
      ingredient_type_id: typeResult!.id,
      // 1 pcs = 100g, so "1 pcs" yields the same macros as "100 g"
      portions: { create: { unit: "pcs", gram_weight: 100 } },
    },
  });
  ingredient_id = ing.id;
});

afterAll(async () => {
  await db.dailyLog.deleteMany({
    where: {
      user_id: { in: [user_id, other_user_id] },
      date: { in: [new Date(TEST_DATE), new Date(TEST_DATE_2), new Date(TEST_DATE_3)] },
    },
  });
  await db.bodyMeasurement.deleteMany({
    where: { user_id, recorded_at: { in: [new Date(TEST_DATE), new Date(TEST_DATE_2)] } },
  });
  if (meal_id) await db.meal.delete({ where: { id: meal_id } });
  if (ingredient_id) await db.ingredient.delete({ where: { id: ingredient_id } });
  await db.user.deleteMany({ where: { email: other_email } });
});

// --- GET / -------------------------------------------------------------------

describe("GET /logs", () => {
  beforeAll(async () => {
    // Seed one log for the main user
    await db.dailyLog.upsert({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
      update: {},
      create: { user_id, date: new Date(TEST_DATE), total_calories: 500 },
    });
  });

  it("200: returns paginated logs for authenticated user", async () => {
    const { status, body } = await request(app)
      .get(BASE)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.data.data).toBeArray();
    expect(body.data.meta).toBeDefined();
    expect(typeof body.data.meta.total).toBe("number");
    expect(typeof body.data.meta.page).toBe("number");
    expect(typeof body.data.meta.limit).toBe("number");
    expect(typeof body.data.meta.total_pages).toBe("number");
    expect(typeof body.data.meta.has_next).toBe("boolean");
    expect(typeof body.data.meta.has_prev).toBe("boolean");
  });

  it("200: seeded log is present in results", async () => {
    const { body } = await request(app)
      .get(`${BASE}?from=${TEST_DATE}&to=${TEST_DATE}`)
      .set(authHeader(user_token));

    const dates = body.data.data.map((l: any) => l.date.slice(0, 10));
    expect(dates).toContain(TEST_DATE);
  });

  it("200: pagination defaults to page=1 limit=10", async () => {
    const { body } = await request(app)
      .get(BASE)
      .set(authHeader(user_token));

    expect(body.data.meta.page).toBe(1);
    expect(body.data.meta.limit).toBe(10);
  });

  it("200: custom page and limit are applied", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}?page=1&limit=5`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.meta.page).toBe(1);
    expect(body.data.meta.limit).toBe(5);
  });

  it("200: from/to date filter narrows results", async () => {
    const { body } = await request(app)
      .get(`${BASE}?from=2000-01-01&to=2000-12-31`)
      .set(authHeader(user_token));

    expect(body.data.data).toBeArray();
    expect(body.data.data.length).toBe(0);
  });

  it("400: from date after to date is rejected", async () => {
    const { status } = await request(app)
      .get(`${BASE}?from=2099-12-31&to=2099-01-01`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: invalid date string in from is rejected", async () => {
    const { status } = await request(app)
      .get(`${BASE}?from=not-a-date`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: page=0 is rejected", async () => {
    const { status } = await request(app)
      .get(`${BASE}?page=0`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: limit exceeding 100 is rejected", async () => {
    const { status } = await request(app)
      .get(`${BASE}?limit=101`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app).get(BASE);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- GET /body ----------------------------------------------------------------

describe("GET /logs/body", () => {
  it("200: returns paginated body measurements", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/body`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.data.data).toBeArray();
    expect(body.data.meta).toBeDefined();
  });

  it("200: date range filter is applied", async () => {
    const { body } = await request(app)
      .get(`${BASE}/body?from=2000-01-01&to=2000-12-31`)
      .set(authHeader(user_token));

    expect(body.data.data.length).toBe(0);
  });

  it("400: invalid from date is rejected", async () => {
    const { status } = await request(app)
      .get(`${BASE}/body?from=bad-date`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app).get(`${BASE}/body`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- GET /:date ---------------------------------------------------------------

describe("GET /logs/:date", () => {
  beforeAll(async () => {
    await db.dailyLog.upsert({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
      update: {},
      create: { user_id, date: new Date(TEST_DATE) },
    });
  });

  it("200: returns the log for an existing date", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/${TEST_DATE}`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.data.date).toBeDefined();
    expect(body.data.meals).toBeArray();
    expect(body.data.ingredients).toBeArray();
  });

  it("404: date with no log returns not found", async () => {
    const { status } = await request(app)
      .get(`${BASE}/2001-01-01`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("400: malformed date param is rejected", async () => {
    const { status } = await request(app)
      .get(`${BASE}/2099-13-01`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: non-date string is rejected", async () => {
    const { status } = await request(app)
      .get(`${BASE}/today`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app).get(`${BASE}/${TEST_DATE}`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- POST /:date/meals --------------------------------------------------------

describe("POST /logs/:date/meals", () => {
  afterAll(async () => {
    await db.dailyLog.deleteMany({
      where: { user_id, date: new Date(TEST_DATE) },
    });
  });

  it("202: creates log and adds meal entry on first log of the day", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/${TEST_DATE}/meals`)
      .set(authHeader(user_token))
      .send({ meal_id, meal_type: "LUNCH", portion_multiplier: 1 });

    expect(status).toBe(StatusCodes.ACCEPTED);
    expect(body.success).toBeTrue();
    expect(body.data.meal_id).toBe(meal_id);
    expect(body.data.meal_type).toBe("LUNCH");
    expect(body.data.portion_multiplier).toBe(1);
    expect(body.data.id).toBeString();
  });

  it("202: second entry on same day increments totals (upsert)", async () => {
    const logBefore = await db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
    });

    await request(app)
      .post(`${BASE}/${TEST_DATE}/meals`)
      .set(authHeader(user_token))
      .send({ meal_id, meal_type: "DINNER", portion_multiplier: 1 });

    const logAfter = await db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
    });

    expect(logAfter!.total_calories).toBeGreaterThan(logBefore!.total_calories);
  });

  it("202: portion_multiplier scales macros proportionally", async () => {
    const meal = await db.meal.findUnique({ where: { id: meal_id } });

    await db.dailyLog.deleteMany({
      where: { user_id, date: new Date(TEST_DATE_2) },
    });

    await request(app)
      .post(`${BASE}/${TEST_DATE_2}/meals`)
      .set(authHeader(user_token))
      .send({ meal_id, meal_type: "BREAKFAST", portion_multiplier: 2 });

    const log = await db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE_2) } },
    });

    expect(log!.total_protein).toBeCloseTo(meal!.protein_grams * 2);
    expect(log!.total_carbs).toBeCloseTo(meal!.carb_grams * 2);
    expect(log!.total_fat).toBeCloseTo(meal!.fat_grams * 2);
  });

  it("404: non-existent meal_id returns not found", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/meals`)
      .set(authHeader(user_token))
      .send({ meal_id: "clxxxxxxxxxxxxxxxxxxxxxxxxx", meal_type: "LUNCH", portion_multiplier: 1 });

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("400: missing meal_id is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/meals`)
      .set(authHeader(user_token))
      .send({ meal_type: "LUNCH", portion_multiplier: 1 });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: invalid meal_type is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/meals`)
      .set(authHeader(user_token))
      .send({ meal_id, meal_type: "BRUNCH", portion_multiplier: 1 });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: portion_multiplier of 0 is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/meals`)
      .set(authHeader(user_token))
      .send({ meal_id, meal_type: "LUNCH", portion_multiplier: 0 });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: portion_multiplier exceeding 10 is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/meals`)
      .set(authHeader(user_token))
      .send({ meal_id, meal_type: "LUNCH", portion_multiplier: 11 });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: bad date format in route param is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/15-03-2099/meals`)
      .set(authHeader(user_token))
      .send({ meal_id, meal_type: "LUNCH", portion_multiplier: 1 });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/meals`)
      .send({ meal_id, meal_type: "LUNCH", portion_multiplier: 1 });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- PUT /:date/meals/:entryId ------------------------------------------------

describe("PUT /logs/:date/meals/:entryId", () => {
  let entry_id: string;
  let other_entry_id: string;

  beforeAll(async () => {
    // Create an entry for the main user
    const res = await request(app)
      .post(`${BASE}/${TEST_DATE}/meals`)
      .set(authHeader(user_token))
      .send({ meal_id, meal_type: "LUNCH", portion_multiplier: 1 });
    entry_id = res.body.data.id;

    // Create a log+entry for the other user
    await db.dailyLog.upsert({
      where: { user_id_date: { user_id: other_user_id, date: new Date(TEST_DATE) } },
      update: {},
      create: { user_id: other_user_id, date: new Date(TEST_DATE) },
    });
    const other_entry = await db.dailyLogMeal.create({
      data: {
        daily_log: { connect: { user_id_date: { user_id: other_user_id, date: new Date(TEST_DATE) } } },
        meal: { connect: { id: meal_id } },
        meal_type: "LUNCH",
        portion_multiplier: 1,
      },
    });
    other_entry_id = other_entry.id;
  });

  afterAll(async () => {
    await db.dailyLog.deleteMany({
      where: { user_id: { in: [user_id, other_user_id] }, date: new Date(TEST_DATE) },
    });
  });

  it("202: updates meal_type of existing entry", async () => {
    const { status, body } = await request(app)
      .put(`${BASE}/${TEST_DATE}/meals/${entry_id}`)
      .set(authHeader(user_token))
      .send({ meal_type: "DINNER" });

    expect(status).toBe(StatusCodes.ACCEPTED);
    expect(body.data.meal_type).toBe("DINNER");
  });

  it("202: updates portion_multiplier and adjusts totals", async () => {
    const logBefore = await db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
    });

    await request(app)
      .put(`${BASE}/${TEST_DATE}/meals/${entry_id}`)
      .set(authHeader(user_token))
      .send({ portion_multiplier: 2 });

    const logAfter = await db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
    });

    expect(logAfter!.total_calories).toBeGreaterThan(logBefore!.total_calories);
  });

  it("400: empty body (no fields) is rejected", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${TEST_DATE}/meals/${entry_id}`)
      .set(authHeader(user_token))
      .send({});

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: invalid portion_multiplier is rejected", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${TEST_DATE}/meals/${entry_id}`)
      .set(authHeader(user_token))
      .send({ portion_multiplier: -1 });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("403: user cannot update another user's meal entry", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${TEST_DATE}/meals/${other_entry_id}`)
      .set(authHeader(user_token))
      .send({ meal_type: "SNACK" });

    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("404: non-existent entry_id returns not found", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${TEST_DATE}/meals/clxxxxxxxxxxxxxxxxxxxxxxxxx`)
      .set(authHeader(user_token))
      .send({ meal_type: "SNACK" });

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${TEST_DATE}/meals/${entry_id}`)
      .send({ meal_type: "SNACK" });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- DELETE /:date/meals/:entryId ---------------------------------------------

describe("DELETE /logs/:date/meals/:entryId", () => {
  let entry_id: string;
  let other_entry_id: string;

  beforeAll(async () => {
    const res = await request(app)
      .post(`${BASE}/${TEST_DATE}/meals`)
      .set(authHeader(user_token))
      .send({ meal_id, meal_type: "LUNCH", portion_multiplier: 1 });
    entry_id = res.body.data.id;

    await db.dailyLog.upsert({
      where: { user_id_date: { user_id: other_user_id, date: new Date(TEST_DATE) } },
      update: {},
      create: { user_id: other_user_id, date: new Date(TEST_DATE) },
    });
    const oe = await db.dailyLogMeal.create({
      data: {
        daily_log: { connect: { user_id_date: { user_id: other_user_id, date: new Date(TEST_DATE) } } },
        meal: { connect: { id: meal_id } },
        meal_type: "LUNCH",
        portion_multiplier: 1,
      },
    });
    other_entry_id = oe.id;
  });

  afterAll(async () => {
    await db.dailyLog.deleteMany({
      where: { user_id: { in: [user_id, other_user_id] }, date: new Date(TEST_DATE) },
    });
  });

  it("403: user cannot delete another user's meal entry", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/meals/${other_entry_id}`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("202: deleting a meal entry decrements daily totals", async () => {
    const logBefore = await db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
    });

    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/meals/${entry_id}`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.ACCEPTED);

    const logAfter = await db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
    });

    expect(logAfter!.total_calories).toBeLessThan(logBefore!.total_calories);
  });

  it("404: deleting already-deleted entry returns not found", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/meals/${entry_id}`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: non-existent entry_id returns not found", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/meals/clxxxxxxxxxxxxxxxxxxxxxxxxx`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/meals/${entry_id}`);

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- POST /:date/ingredients --------------------------------------------------

describe("POST /logs/:date/ingredients", () => {
  afterAll(async () => {
    await db.dailyLog.deleteMany({
      where: { user_id, date: { in: [new Date(TEST_DATE), new Date(TEST_DATE_3)] } },
    });
  });

  it("202: creates log and adds ingredient entry (unit=g)", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/${TEST_DATE}/ingredients`)
      .set(authHeader(user_token))
      .send({ ingredient_id, type: "LUNCH", quantity: 100, unit: "g" });

    expect(status).toBe(StatusCodes.ACCEPTED);
    expect(body.success).toBeTrue();
    expect(body.data.ingredient_id).toBe(ingredient_id);
    expect(body.data.type).toBe("LUNCH");
    expect(body.data.quantity).toBe(100);
    expect(body.data.unit).toBe("g");
    expect(body.data.id).toBeString();
  });

  it("202: macros calculated correctly for gram-based quantity", async () => {
    // ingredient: protein 20/100g, carbs 10/100g, fat 5/100g → at 100g: 20/10/5
    const log = await db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
    });
    expect(log!.total_protein).toBeCloseTo(20);
    expect(log!.total_carbs).toBeCloseTo(10);
    expect(log!.total_fat).toBeCloseTo(5);
  });

  it("202: pcs unit converts via its portion before calculating macros", async () => {
    // pcs portion = 100g → 1 pcs = 100g → macros same as 100g
    await request(app)
      .post(`${BASE}/${TEST_DATE_3}/ingredients`)
      .set(authHeader(user_token))
      .send({ ingredient_id, type: "SNACK", quantity: 1, unit: "pcs" });

    const log = await db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE_3) } },
    });
    expect(log!.total_protein).toBeCloseTo(20);
  });

  it("404: non-existent ingredient_id returns not found", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/ingredients`)
      .set(authHeader(user_token))
      .send({ ingredient_id: "clxxxxxxxxxxxxxxxxxxxxxxxxx", type: "LUNCH", quantity: 100, unit: "g" });

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("400: missing ingredient_id is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/ingredients`)
      .set(authHeader(user_token))
      .send({ type: "LUNCH", quantity: 100, unit: "g" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: missing type is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/ingredients`)
      .set(authHeader(user_token))
      .send({ ingredient_id, quantity: 100, unit: "g" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: invalid type is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/ingredients`)
      .set(authHeader(user_token))
      .send({ ingredient_id, type: "BRUNCH", quantity: 100, unit: "g" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: quantity of 0 is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/ingredients`)
      .set(authHeader(user_token))
      .send({ ingredient_id, type: "LUNCH", quantity: 0, unit: "g" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: negative quantity is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/ingredients`)
      .set(authHeader(user_token))
      .send({ ingredient_id, type: "LUNCH", quantity: -50, unit: "g" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: quantity over 10000 is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/ingredients`)
      .set(authHeader(user_token))
      .send({ ingredient_id, type: "LUNCH", quantity: 10001, unit: "g" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: unknown unit is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/ingredients`)
      .set(authHeader(user_token))
      .send({ ingredient_id, type: "LUNCH", quantity: 100, unit: "gallon" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/ingredients`)
      .send({ ingredient_id, type: "LUNCH", quantity: 100, unit: "g" });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- PUT /:date/ingredients/:entryId -----------------------------------------

describe("PUT /logs/:date/ingredients/:entryId", () => {
  let entry_id: string;
  let other_entry_id: string;

  beforeAll(async () => {
    const res = await request(app)
      .post(`${BASE}/${TEST_DATE}/ingredients`)
      .set(authHeader(user_token))
      .send({ ingredient_id, type: "LUNCH", quantity: 100, unit: "g" });
    entry_id = res.body.data.id;

    await db.dailyLog.upsert({
      where: { user_id_date: { user_id: other_user_id, date: new Date(TEST_DATE) } },
      update: {},
      create: { user_id: other_user_id, date: new Date(TEST_DATE) },
    });
    const oe = await db.dailyLogIngredient.create({
      data: {
        daily_log: { connect: { user_id_date: { user_id: other_user_id, date: new Date(TEST_DATE) } } },
        ingredient: { connect: { id: ingredient_id } },
        type: "LUNCH",
        quantity: 100,
        unit: "g",
      },
    });
    other_entry_id = oe.id;
  });

  afterAll(async () => {
    await db.dailyLog.deleteMany({
      where: { user_id: { in: [user_id, other_user_id] }, date: new Date(TEST_DATE) },
    });
  });

  it("202: updates quantity and adjusts daily totals", async () => {
    const logBefore = await db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
    });

    const { status, body } = await request(app)
      .put(`${BASE}/${TEST_DATE}/ingredients/${entry_id}`)
      .set(authHeader(user_token))
      .send({ quantity: 200 });

    expect(status).toBe(StatusCodes.ACCEPTED);
    expect(body.data.quantity).toBe(200);

    const logAfter = await db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
    });
    expect(logAfter!.total_calories).toBeGreaterThan(logBefore!.total_calories);
  });

  it("202: updates unit only", async () => {
    const { status, body } = await request(app)
      .put(`${BASE}/${TEST_DATE}/ingredients/${entry_id}`)
      .set(authHeader(user_token))
      .send({ unit: "kg" });

    expect(status).toBe(StatusCodes.ACCEPTED);
    expect(body.data.unit).toBe("kg");
  });

  it("400: empty body (no fields) is rejected", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${TEST_DATE}/ingredients/${entry_id}`)
      .set(authHeader(user_token))
      .send({});

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: negative quantity is rejected", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${TEST_DATE}/ingredients/${entry_id}`)
      .set(authHeader(user_token))
      .send({ quantity: -10 });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("403: user cannot update another user's ingredient entry", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${TEST_DATE}/ingredients/${other_entry_id}`)
      .set(authHeader(user_token))
      .send({ quantity: 50 });

    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("404: non-existent entry_id returns not found", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${TEST_DATE}/ingredients/clxxxxxxxxxxxxxxxxxxxxxxxxx`)
      .set(authHeader(user_token))
      .send({ quantity: 100 });

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${TEST_DATE}/ingredients/${entry_id}`)
      .send({ quantity: 100 });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- DELETE /:date/ingredients/:entryId ---------------------------------------

describe("DELETE /logs/:date/ingredients/:entryId", () => {
  let entry_id: string;
  let other_entry_id: string;

  beforeAll(async () => {
    const res = await request(app)
      .post(`${BASE}/${TEST_DATE}/ingredients`)
      .set(authHeader(user_token))
      .send({ ingredient_id, type: "LUNCH", quantity: 100, unit: "g" });
    entry_id = res.body.data.id;

    await db.dailyLog.upsert({
      where: { user_id_date: { user_id: other_user_id, date: new Date(TEST_DATE) } },
      update: {},
      create: { user_id: other_user_id, date: new Date(TEST_DATE) },
    });
    const oe = await db.dailyLogIngredient.create({
      data: {
        daily_log: { connect: { user_id_date: { user_id: other_user_id, date: new Date(TEST_DATE) } } },
        ingredient: { connect: { id: ingredient_id } },
        type: "LUNCH",
        quantity: 100,
        unit: "g",
      },
    });
    other_entry_id = oe.id;
  });

  afterAll(async () => {
    await db.dailyLog.deleteMany({
      where: { user_id: { in: [user_id, other_user_id] }, date: new Date(TEST_DATE) },
    });
  });

  it("403: user cannot delete another user's ingredient entry", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/ingredients/${other_entry_id}`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("202: deletes ingredient entry and decrements totals", async () => {
    const logBefore = await db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
    });

    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/ingredients/${entry_id}`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.ACCEPTED);

    const logAfter = await db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
    });
    expect(logAfter!.total_calories).toBeLessThan(logBefore!.total_calories);
  });

  it("404: deleting already-deleted entry returns not found", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/ingredients/${entry_id}`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: non-existent entry_id returns not found", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/ingredients/clxxxxxxxxxxxxxxxxxxxxxxxxx`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/ingredients/${entry_id}`);

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- POST /:date/body ---------------------------------------------------------

describe("POST /logs/:date/body", () => {
  let measurement_id: string;

  afterAll(async () => {
    await db.dailyLog.deleteMany({
      where: { user_id, date: { in: [new Date(TEST_DATE), new Date(TEST_DATE_2)] } },
    });
    await db.bodyMeasurement.deleteMany({
      where: { user_id, recorded_at: { in: [new Date(TEST_DATE), new Date(TEST_DATE_2)] } },
    });
  });

  it("202: creates body measurement and links it to the daily log", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/${TEST_DATE}/body`)
      .set(authHeader(user_token))
      .send({ weight_kg: 75, height_cm: 175, waist_cm: 85 });

    expect(status).toBe(StatusCodes.ACCEPTED);
    expect(body.success).toBeTrue();
    expect(body.data.weight_kg).toBe(75);
    expect(body.data.id).toBeString();
    measurement_id = body.data.id;

    const log = await db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
    });
    expect(log!.measurement_id).toBe(measurement_id);
  });

  it("202: creates measurement with only weight (height and waist from profile)", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/${TEST_DATE_2}/body`)
      .set(authHeader(user_token))
      .send({ weight_kg: 74 });

    expect(status).toBe(StatusCodes.ACCEPTED);
    expect(body.data.weight_kg).toBe(74);
  });

  it("202: derived metrics (bmi, bmr, tdee) are computed", async () => {
    const m = await db.bodyMeasurement.findUnique({ where: { id: measurement_id } });
    expect(m!.bmi).toBeNumber();
    expect(m!.bmr).toBeNumber();
    expect(m!.tdee).toBeNumber();
  });

  it("202: upserting on same date+time overwrites the measurement", async () => {
    const res = await request(app)
      .post(`${BASE}/${TEST_DATE}/body`)
      .set(authHeader(user_token))
      .send({ weight_kg: 76, height_cm: 175 });

    expect(res.status).toBe(StatusCodes.ACCEPTED);
    expect(res.body.data.id).toBe(measurement_id);
    expect(res.body.data.weight_kg).toBe(76);
  });

  it("202: most-recent measurement updates the user profile weight", async () => {
    // Use a date after TEST_DATE_2 so this is definitively the latest entry
    const latest_date = "2099-03-20";
    await request(app)
      .post(`${BASE}/${latest_date}/body`)
      .set(authHeader(user_token))
      .send({ weight_kg: 77, height_cm: 175 });

    const profile = await db.userProfile.findUnique({ where: { user_id } });
    expect(profile!.weight).toBe(77);

    await db.dailyLog.deleteMany({ where: { user_id, date: new Date(latest_date) } });
    await db.bodyMeasurement.deleteMany({ where: { user_id, recorded_at: new Date(latest_date) } });
  });

  it("400: missing weight_kg is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/body`)
      .set(authHeader(user_token))
      .send({ height_cm: 175 });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: negative weight_kg is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/body`)
      .set(authHeader(user_token))
      .send({ weight_kg: -1 });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: zero height_cm is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/body`)
      .set(authHeader(user_token))
      .send({ weight_kg: 70, height_cm: 0 });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/body`)
      .send({ weight_kg: 75 });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- PUT /:date/body/:entryId -------------------------------------------------

describe("PUT /logs/:date/body/:entryId", () => {
  let entry_id: string;
  let other_entry_id: string;

  beforeAll(async () => {
    const res = await request(app)
      .post(`${BASE}/${TEST_DATE}/body`)
      .set(authHeader(user_token))
      .send({ weight_kg: 75, height_cm: 175 });
    entry_id = res.body.data.id;

    // Create an entry for the other user (needs a profile to exist)
    const otherProfile = await db.userProfile.findUnique({ where: { user_id: other_user_id } });
    if (!otherProfile) {
      await db.userProfile.create({
        data: {
          user_id: other_user_id,
          name: "Other",
          gender: "MALE",
          date_of_birth: new Date("1990-01-01"),
          height: 170,
          weight: 70,
          activity_level: "SEDENTARY",
          progress_pace: "BALANCED",
          time_zone: "UTC",
        },
      });
    }
    const om = await db.bodyMeasurement.create({
      data: { user_id: other_user_id, recorded_at: new Date(TEST_DATE), weight_kg: 70, height_cm: 170 },
    });
    other_entry_id = om.id;
  });

  afterAll(async () => {
    await db.dailyLog.deleteMany({
      where: { user_id, date: new Date(TEST_DATE) },
    });
    await db.bodyMeasurement.deleteMany({
      where: { user_id: { in: [user_id, other_user_id] }, recorded_at: new Date(TEST_DATE) },
    });
    await db.userProfile.deleteMany({ where: { user_id: other_user_id } });
  });

  it("200: updates weight and recomputes derived metrics", async () => {
    const { status, body } = await request(app)
      .put(`${BASE}/${TEST_DATE}/body/${entry_id}`)
      .set(authHeader(user_token))
      .send({ weight_kg: 80 });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.weight_kg).toBe(80);
    expect(body.data.bmi).toBeNumber();
  });

  it("200: partial update only changes provided fields", async () => {
    const before = await db.bodyMeasurement.findUnique({ where: { id: entry_id } });

    await request(app)
      .put(`${BASE}/${TEST_DATE}/body/${entry_id}`)
      .set(authHeader(user_token))
      .send({ waist_cm: 88 });

    const after = await db.bodyMeasurement.findUnique({ where: { id: entry_id } });
    expect(after!.waist_cm).toBe(88);
    expect(after!.weight_kg).toBe(before!.weight_kg);
  });

  it("404: non-existent entry_id returns not found", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${TEST_DATE}/body/clxxxxxxxxxxxxxxxxxxxxxxxxx`)
      .set(authHeader(user_token))
      .send({ weight_kg: 70 });

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("403: cannot update another user's measurement", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${TEST_DATE}/body/${other_entry_id}`)
      .set(authHeader(user_token))
      .send({ weight_kg: 60 });

    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${TEST_DATE}/body/${entry_id}`)
      .send({ weight_kg: 70 });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- DELETE /:date/body/:entryId ----------------------------------------------

describe("DELETE /logs/:date/body/:entryId", () => {
  let entry_id: string;
  let other_entry_id: string;

  beforeAll(async () => {
    const res = await request(app)
      .post(`${BASE}/${TEST_DATE}/body`)
      .set(authHeader(user_token))
      .send({ weight_kg: 75, height_cm: 175 });
    entry_id = res.body.data.id;

    const otherProfile = await db.userProfile.findUnique({ where: { user_id: other_user_id } });
    if (!otherProfile) {
      await db.userProfile.create({
        data: {
          user_id: other_user_id,
          name: "Other",
          gender: "MALE",
          date_of_birth: new Date("1990-01-01"),
          height: 170,
          weight: 70,
          activity_level: "SEDENTARY",
          progress_pace: "BALANCED",
          time_zone: "UTC",
        },
      });
    }
    const om = await db.bodyMeasurement.create({
      data: { user_id: other_user_id, recorded_at: new Date(TEST_DATE_2), weight_kg: 70, height_cm: 170 },
    });
    other_entry_id = om.id;
  });

  afterAll(async () => {
    await db.dailyLog.deleteMany({
      where: { user_id, date: new Date(TEST_DATE) },
    });
    const ids = [entry_id, other_entry_id].filter(Boolean);
    if (ids.length) {
      await db.bodyMeasurement.deleteMany({ where: { id: { in: ids } } });
    }
    await db.userProfile.deleteMany({ where: { user_id: other_user_id } });
  });

  it("403: cannot delete another user's measurement", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/body/${other_entry_id}`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("200: deletes measurement and unlinks from daily log", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/body/${entry_id}`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.OK);

    const log = await db.dailyLog.findUnique({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
    });
    expect(log?.measurement_id).toBeNull();
  });

  it("404: deleting already-deleted entry returns not found", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/body/${entry_id}`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: non-existent entry_id returns not found", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/body/clxxxxxxxxxxxxxxxxxxxxxxxxx`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/body/${entry_id}`);

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- Water endpoints ----------------------------------------------------------

describe("POST /:date/water", () => {
  afterAll(async () => {
    await db.dailyLog.deleteMany({
      where: { user_id, date: new Date(TEST_DATE) },
    });
  });

  it("200: creates log and records water on first entry", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/${TEST_DATE}/water`)
      .set(authHeader(user_token))
      .send({ water_ml: 250 });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.water_ml).toBe(250);
  });

  it("200: subsequent entries increment the total", async () => {
    const { body } = await request(app)
      .post(`${BASE}/${TEST_DATE}/water`)
      .set(authHeader(user_token))
      .send({ water_ml: 250 });

    expect(body.data.water_ml).toBe(500);
  });

  it("400: water_ml of 0 is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/water`)
      .set(authHeader(user_token))
      .send({ water_ml: 0 });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: negative water_ml is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/water`)
      .set(authHeader(user_token))
      .send({ water_ml: -100 });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: missing water_ml is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/water`)
      .set(authHeader(user_token))
      .send({});

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/water`)
      .send({ water_ml: 250 });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

describe("GET /:date/water", () => {
  beforeAll(async () => {
    await db.dailyLog.upsert({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
      update: { water_ml: 750 },
      create: { user_id, date: new Date(TEST_DATE), water_ml: 750 },
    });
  });

  afterAll(async () => {
    await db.dailyLog.deleteMany({
      where: { user_id, date: new Date(TEST_DATE) },
    });
  });

  it("200: returns current water total for the day", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/${TEST_DATE}/water`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.water_ml).toBe(750);
  });

  it("200: returns 0 when no log exists for the date", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/2001-06-01/water`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.water_ml).toBe(0);
  });

  it("400: invalid date param is rejected", async () => {
    const { status } = await request(app)
      .get(`${BASE}/not-a-date/water`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app).get(`${BASE}/${TEST_DATE}/water`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

describe("DELETE /:date/water", () => {
  beforeAll(async () => {
    await db.dailyLog.upsert({
      where: { user_id_date: { user_id, date: new Date(TEST_DATE) } },
      update: { water_ml: 1000 },
      create: { user_id, date: new Date(TEST_DATE), water_ml: 1000 },
    });
  });

  afterAll(async () => {
    await db.dailyLog.deleteMany({
      where: { user_id, date: new Date(TEST_DATE) },
    });
  });

  it("200: decrements water_ml by the given amount", async () => {
    const { status, body } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/water`)
      .set(authHeader(user_token))
      .send({ water_ml: 250 });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.water_ml).toBe(750);
  });

  it("200: decrementing more than current amount clamps to 0", async () => {
    const { status, body } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/water`)
      .set(authHeader(user_token))
      .send({ water_ml: 9999 });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.water_ml).toBe(0);
  });

  it("200: deleting water when no log exists returns water_ml: 0", async () => {
    const { status, body } = await request(app)
      .delete(`${BASE}/2001-07-01/water`)
      .set(authHeader(user_token))
      .send({ water_ml: 250 });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.water_ml).toBe(0);
  });

  it("400: water_ml of 0 is rejected", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/water`)
      .set(authHeader(user_token))
      .send({ water_ml: 0 });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: missing water_ml is rejected", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/water`)
      .set(authHeader(user_token))
      .send({});

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/water`)
      .send({ water_ml: 250 });

    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- Photo endpoints (WIP) ----------------------------------------------------

describe("Photo endpoints (WIP)", () => {
  it("501: POST /:date/photo returns not implemented", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${TEST_DATE}/photo`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.NOT_IMPLEMENTED);
  });

  it("501: PUT /:date/photo/:entryId returns not implemented", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${TEST_DATE}/photo/clxxxxxxxxxxxxxxxxxxxxxxxxx`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.NOT_IMPLEMENTED);
  });

  it("501: DELETE /:date/photo/:entryId returns not implemented", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${TEST_DATE}/photo/clxxxxxxxxxxxxxxxxxxxxxxxxx`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.NOT_IMPLEMENTED);
  });
});
