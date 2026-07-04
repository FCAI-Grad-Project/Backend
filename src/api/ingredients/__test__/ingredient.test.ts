import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import request from "supertest";
import { StatusCodes } from "http-status-codes";
import { AccountStatus } from "../../../models/enums";
import { app } from "../../../app";
import { db } from "../../../lib/db";

const BASE = "/api/ingredients";
const AUTH_BASE = "/api/auth";

const ADMIN = { email: "admin@app.com", password: "Admin@123456" };
const USER = { email: "user@app.com", password: "User@123456" };

async function login(credentials: { email: string; password: string }) {
  const { body } = await request(app).post(`${AUTH_BASE}/login`).send(credentials);
  return body.data as { access_token: string };
}

function authHeader(token: string) {
  return { Authorization: `Bearer ${token}` };
}

// --- Setup --------------------------------------------------------------------

let admin_token: string;
let user_token: string;
let other_user_token: string;
let other_user_id: string;
let ingredient_type_id: string;

const other_email = `ing-other-${Date.now()}@test.com`;
const other_password = "Other@123456";

beforeAll(async () => {
  const [adminAuth, userAuth] = await Promise.all([login(ADMIN), login(USER)]);
  admin_token = adminAuth.access_token;
  user_token = userAuth.access_token;

  const hashed = await Bun.password.hash(other_password);
  const other = await db.user.create({
    data: { email: other_email, hashed_password: hashed, account_status: AccountStatus.ACTIVE },
  });
  other_user_id = other.id;
  const otherAuth = await login({ email: other_email, password: other_password });
  other_user_token = otherAuth.access_token;

  // Grab a seeded ingredient type
  const ingType = await db.ingredientType.findFirst();
  if (!ingType) throw new Error("No ingredient types seeded — run prisma db seed first");
  ingredient_type_id = ingType.id;
});

afterAll(async () => {
  await db.user.deleteMany({ where: { email: other_email } });
});

// --- Helpers ------------------------------------------------------------------

function ingredientPayload(overrides: object = {}) {
  return {
    name: `Ingredient-${Date.now()}`,
    protein_per_100g: 5,
    fat_per_100g: 2,
    carbs_per_100g: 10,
    calories_per_100g: 77,
    ingredient_type_id,
    ...overrides,
  };
}

async function createIngredient(token: string, overrides: object = {}) {
  const { body } = await request(app)
    .post(BASE)
    .set(authHeader(token))
    .send(ingredientPayload(overrides));
  return body.data as { id: string };
}

// --- GET / and GET /:id -------------------------------------------------------

describe("GET /ingredients", () => {
  it("200: anyone can list ingredients without auth", async () => {
    const { status, body } = await request(app).get(BASE);
    expect(status).toBe(StatusCodes.OK);
    expect(body.data.ingredients).toBeArray();
  });
});

describe("GET /ingredients/:ingredient_id", () => {
  let ingredient_id: string;

  beforeAll(async () => {
    const ing = await createIngredient(admin_token);
    ingredient_id = ing.id;
  });

  afterAll(async () => {
    await db.ingredient.deleteMany({ where: { id: ingredient_id } });
  });

  it("200: anyone can fetch a single ingredient without auth", async () => {
    const { status } = await request(app).get(`${BASE}/${ingredient_id}`);
    expect(status).toBe(StatusCodes.OK);
  });

  it("404: non-existent ingredient", async () => {
    const { status } = await request(app).get(`${BASE}/clxxxxxxxxxxxxxxxxxxxxxxxxx`);
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });
});

// --- POST / -------------------------------------------------------------------

describe("POST /ingredients", () => {
  const created_ids: string[] = [];

  afterAll(async () => {
    if (created_ids.length) await db.ingredient.deleteMany({ where: { id: { in: created_ids } } });
  });

  it("401: unauthenticated cannot create", async () => {
    const { status } = await request(app).post(BASE).send(ingredientPayload());
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: regular user cannot create an ingredient", async () => {
    const { status } = await request(app)
      .post(BASE)
      .set(authHeader(user_token))
      .send(ingredientPayload());
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("201: admin can create an ingredient", async () => {
    const { status, body } = await request(app)
      .post(BASE)
      .set(authHeader(admin_token))
      .send(ingredientPayload());
    expect(status).toBe(StatusCodes.CREATED);
    created_ids.push(body.data.id);
  });

  it("400: missing required fields", async () => {
    const { status } = await request(app)
      .post(BASE)
      .set(authHeader(admin_token))
      .send({ name: "Incomplete" });
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });
});

// --- PUT /:ingredient_id ------------------------------------------------------

describe("PUT /ingredients/:ingredient_id - permissions", () => {
  let user_ingredient_id: string;

  beforeAll(async () => {
    const ing = await createIngredient(admin_token);
    user_ingredient_id = ing.id;
  });

  afterAll(async () => {
    await db.ingredient.deleteMany({ where: { id: user_ingredient_id } });
  });

  it("401: unauthenticated cannot update", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${user_ingredient_id}`)
      .send({ name: "Hacked" });
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: non-admin user cannot update", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${user_ingredient_id}`)
      .set(authHeader(user_token))
      .send({ name: "Updated By Owner" });
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("403: other user cannot update someone else's ingredient", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${user_ingredient_id}`)
      .set(authHeader(other_user_token))
      .send({ name: "Stolen Update" });
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("202: admin can update any ingredient", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${user_ingredient_id}`)
      .set(authHeader(admin_token))
      .send({ name: "Admin Updated" });
    expect(status).toBe(StatusCodes.ACCEPTED);
  });
});

// --- DELETE /:ingredient_id ---------------------------------------------------

describe("DELETE /ingredients/:ingredient_id - permissions", () => {
  it("401: unauthenticated cannot delete", async () => {
    const ing = await createIngredient(admin_token);
    const { status } = await request(app).delete(`${BASE}/${ing.id}`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
    await db.ingredient.delete({ where: { id: ing.id } });
  });

  it("403: other user cannot delete someone else's ingredient", async () => {
    const ing = await createIngredient(admin_token);
    const { status } = await request(app)
      .delete(`${BASE}/${ing.id}`)
      .set(authHeader(other_user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
    await db.ingredient.delete({ where: { id: ing.id } });
  });

  it("403: non-admin user cannot delete their own ingredient", async () => {
    const ing = await createIngredient(admin_token);
    const { status } = await request(app)
      .delete(`${BASE}/${ing.id}`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
    await db.ingredient.deleteMany({ where: { id: ing.id } });
  });

  it("202: admin can delete any ingredient", async () => {
    const ing = await createIngredient(admin_token);
    const { status } = await request(app)
      .delete(`${BASE}/${ing.id}`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.ACCEPTED);
  });
});

// --- Alternatives (admin-only) ------------------------------------------------

describe("Ingredient alternatives - admin only", () => {
  let ing_a_id: string;
  let ing_b_id: string;

  beforeAll(async () => {
    const [a, b] = await Promise.all([
      createIngredient(admin_token, { name: `AltA-${Date.now()}` }),
      createIngredient(admin_token, { name: `AltB-${Date.now()}` }),
    ]);
    ing_a_id = a.id;
    ing_b_id = b.id;
  });

  afterAll(async () => {
    await db.ingredient.deleteMany({ where: { id: { in: [ing_a_id, ing_b_id] } } });
  });

  it("403: regular user cannot add alternatives", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${ing_a_id}/alternatives`)
      .set(authHeader(user_token))
      .send({ alternative_ids: [ing_b_id] });
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("201: admin can add alternatives", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${ing_a_id}/alternatives`)
      .set(authHeader(admin_token))
      .send({ alternative_ids: [ing_b_id] });
    expect(status).toBe(StatusCodes.CREATED);
  });

  it("200: anyone can list alternatives", async () => {
    const { status, body } = await request(app).get(`${BASE}/${ing_a_id}/alternatives`);
    expect(status).toBe(StatusCodes.OK);
    const alt_ids = body.data.map((a: any) => a.alt_ingredient.id);
    expect(alt_ids).toContain(ing_b_id);
  });

  it("403: regular user cannot delete alternatives", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${ing_a_id}/alternatives/${ing_b_id}`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("202: admin can delete alternatives", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${ing_a_id}/alternatives/${ing_b_id}`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.ACCEPTED);
  });
});

// --- Portions -----------------------------------------------------------------

describe("Ingredient portions - admin only", () => {
  let ingredient_id: string;
  let portion_id: string;

  beforeAll(async () => {
    const ing = await createIngredient(admin_token, {
      name: `Portioned-${Date.now()}`,
    });
    ingredient_id = ing.id;
  });

  afterAll(async () => {
    await db.ingredient.deleteMany({ where: { id: ingredient_id } });
  });

  it("403: regular user cannot add a portion", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${ingredient_id}/portions`)
      .set(authHeader(user_token))
      .send({ unit: "pcs", gram_weight: 50 });
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("400: rejects 'g' as a portion unit", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${ingredient_id}/portions`)
      .set(authHeader(admin_token))
      .send({ unit: "g", gram_weight: 1 });
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("201: admin can add a portion", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/${ingredient_id}/portions`)
      .set(authHeader(admin_token))
      .send({ unit: "pcs", gram_weight: 50 });
    expect(status).toBe(StatusCodes.CREATED);
    expect(body.data.unit).toBe("pcs");
    expect(body.data.gram_weight).toBe(50);
    portion_id = body.data.id;
  });

  it("409: duplicate unit for the same ingredient is rejected", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${ingredient_id}/portions`)
      .set(authHeader(admin_token))
      .send({ unit: "pcs", gram_weight: 60 });
    expect(status).toBe(StatusCodes.CONFLICT);
  });

  it("200: anyone can list portions", async () => {
    const { status, body } = await request(app).get(
      `${BASE}/${ingredient_id}/portions`,
    );
    expect(status).toBe(StatusCodes.OK);
    expect(body.data.map((p: any) => p.unit)).toContain("pcs");
  });

  it("202: admin can update a portion", async () => {
    const { status, body } = await request(app)
      .put(`${BASE}/${ingredient_id}/portions/${portion_id}`)
      .set(authHeader(admin_token))
      .send({ gram_weight: 75 });
    expect(status).toBe(StatusCodes.ACCEPTED);
    expect(body.data.gram_weight).toBe(75);
  });

  it("404: updating a portion of the wrong ingredient", async () => {
    const { status } = await request(app)
      .put(`${BASE}/clxxxxxxxxxxxxxxxxxxxxxxxxx/portions/${portion_id}`)
      .set(authHeader(admin_token))
      .send({ gram_weight: 80 });
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("200: portion appears on the ingredient detail response", async () => {
    const { status, body } = await request(app).get(`${BASE}/${ingredient_id}`);
    expect(status).toBe(StatusCodes.OK);
    expect(body.data.serving_options.map((p: any) => p.unit)).toContain("pcs");
  });

  it("403: regular user cannot delete a portion", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${ingredient_id}/portions/${portion_id}`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("202: admin can delete a portion", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${ingredient_id}/portions/${portion_id}`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.ACCEPTED);
  });
});

// --- Favorites ----------------------------------------------------------------

describe("GET /ingredients/favorites", () => {
  it("401: unauthenticated cannot get favorites", async () => {
    const { status } = await request(app).get(`${BASE}/favorites`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("200: authenticated user gets their favorites list", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/favorites`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.OK);
    expect(body.data).toBeArray();
  });
});

describe("POST /ingredients/:ingredient_id/favorites", () => {
  let ingredient_id: string;

  beforeAll(async () => {
    const ing = await createIngredient(admin_token);
    ingredient_id = ing.id;
  });

  afterAll(async () => {
    await db.favoriteIngredient.deleteMany({ where: { ingredient_id } });
    await db.ingredient.deleteMany({ where: { id: ingredient_id } });
  });

  it("401: unauthenticated cannot favorite", async () => {
    const { status } = await request(app).post(`${BASE}/${ingredient_id}/favorites`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("404: favoriting a non-existent ingredient", async () => {
    const { status } = await request(app)
      .post(`${BASE}/clxxxxxxxxxxxxxxxxxxxxxxxxx/favorites`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("200: user can favorite an ingredient", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${ingredient_id}/favorites`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.OK);
  });

  it("200: favoriting the same ingredient again is idempotent", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${ingredient_id}/favorites`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.OK);
  });

  it("200: favorited ingredient appears in GET /favorites", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/favorites`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.OK);
    const ids = body.data.map((f: any) => f.ingredient_id);
    expect(ids).toContain(ingredient_id);
  });
});

describe("DELETE /ingredients/:ingredient_id/favorites", () => {
  let ingredient_id: string;

  beforeAll(async () => {
    const ing = await createIngredient(admin_token);
    ingredient_id = ing.id;
    await request(app)
      .post(`${BASE}/${ingredient_id}/favorites`)
      .set(authHeader(user_token));
  });

  afterAll(async () => {
    await db.favoriteIngredient.deleteMany({ where: { ingredient_id } });
    await db.ingredient.deleteMany({ where: { id: ingredient_id } });
  });

  it("401: unauthenticated cannot unfavorite", async () => {
    const { status } = await request(app).delete(`${BASE}/${ingredient_id}/favorites`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("404: unfavoriting a non-existent ingredient", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/clxxxxxxxxxxxxxxxxxxxxxxxxx/favorites`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("202: user can unfavorite an ingredient", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${ingredient_id}/favorites`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.ACCEPTED);
  });

  it("200: unfavorited ingredient no longer appears in GET /favorites", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/favorites`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.OK);
    const ids = body.data.map((f: any) => f.ingredient_id);
    expect(ids).not.toContain(ingredient_id);
  });
});

// --- GET /history ------------------------------------------------------------

describe("GET /ingredients/history", () => {
  const LOG_DATE = "2099-02-15";
  let ingredient_id: string;
  let user_id: string;

  beforeAll(async () => {
    const user = await db.user.findUnique({ where: { email: USER.email } });
    user_id = user!.id;

    const ing = await createIngredient(admin_token, { name: `HistoryIng-${Date.now()}` });
    ingredient_id = ing.id;

    await request(app)
      .post(`/api/logs/${LOG_DATE}/ingredients`)
      .set(authHeader(user_token))
      .send({ ingredient_id, type: "LUNCH", quantity: 100, unit: "g" });
  });

  afterAll(async () => {
    await db.dailyLog.deleteMany({ where: { user_id, date: new Date(LOG_DATE) } });
    await db.ingredient.deleteMany({ where: { id: ingredient_id } });
  });

  it("401: unauthenticated cannot access history", async () => {
    const { status } = await request(app).get(`${BASE}/history`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("200: authenticated user gets their ingredient history", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/history`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.OK);
    expect(body.data.history).toBeArray();
    expect(body.data.meta).toBeDefined();
  });

  it("200: logged ingredient appears in history with correct shape", async () => {
    const { body } = await request(app)
      .get(`${BASE}/history`)
      .set(authHeader(user_token));
    const entry = body.data.history.find((e: any) => e.ingredient?.id === ingredient_id);
    expect(entry).toBeDefined();
    expect(entry.quantity).toBe(100);
    expect(entry.unit).toBe("g");
    expect(entry.daily_log.date).toBeDefined();
  });

  it("200: other user does not see the ingredient in their own history", async () => {
    const { body } = await request(app)
      .get(`${BASE}/history`)
      .set(authHeader(other_user_token));
    const ingredient_ids = body.data.history.map((e: any) => e.ingredient?.id);
    expect(ingredient_ids).not.toContain(ingredient_id);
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

// --- POST /:id/upload ---------------------------------------------------------

describe("POST /:id/upload - onlyAdmin guard", () => {
  let ing_id: string;

  beforeAll(async () => {
    const ing = await createIngredient(admin_token);
    ing_id = ing.id;
  });

  afterAll(async () => {
    await db.ingredient.deleteMany({ where: { id: ing_id } });
  });

  it("401: unauthenticated cannot upload photo", async () => {
    const { status } = await request(app).post(`${BASE}/${ing_id}/upload`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: non-owner cannot upload photo", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${ing_id}/upload`)
      .set(authHeader(other_user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("403: non-admin user cannot upload photo", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${ing_id}/upload`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("400: admin passes the guard (no file → bad request)", async () => {
    const { status } = await request(app)
      .post(`${BASE}/${ing_id}/upload`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });
});

// --- DELETE /:id/photo --------------------------------------------------------

describe("DELETE /:id/photo - onlyAdmin guard", () => {
  let ing_id: string;

  beforeAll(async () => {
    const ing = await createIngredient(admin_token);
    ing_id = ing.id;
  });

  afterAll(async () => {
    await db.ingredient.deleteMany({ where: { id: ing_id } });
  });

  it("401: unauthenticated cannot delete photo", async () => {
    const { status } = await request(app).delete(`${BASE}/${ing_id}/photo`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("403: non-owner cannot delete photo", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${ing_id}/photo`)
      .set(authHeader(other_user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("404: nonexistent ingredient returns not found", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/clxxxxxxxxxxxxxxxxxxxxxxxxx/photo`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("403: non-admin user cannot delete photo", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${ing_id}/photo`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("202: admin passes the guard (no image key → still 202)", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${ing_id}/photo`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.ACCEPTED);
  });
});

// --- Creator deleted ----------------------------------------------------------

describe("ingredient behaviour after creator is deleted", () => {
  let ephemeral_token: string;
  let ephemeral_id: string;
  let orphan_ing_id: string;

  beforeAll(async () => {
    const email = `ephemeral-ing-${Date.now()}@test.com`;
    const hashed = await Bun.password.hash("Temp@123456");
    const user = await db.user.create({
      data: { email, hashed_password: hashed, account_status: AccountStatus.ACTIVE },
    });
    ephemeral_id = user.id;
    const auth = await login({ email, password: "Temp@123456" });
    ephemeral_token = auth.access_token;

    const ing = await db.ingredient.create({
      data: {
        name: `Orphan-${Date.now()}`,
        protein_per_100g: 5,
        fat_per_100g: 2,
        carbs_per_100g: 10,
        calories_per_100g: 77,
        ingredient_type_id,
        created_by: ephemeral_id,
      },
    });
    orphan_ing_id = ing.id;

    // Delete the creator — created_by becomes null (onDelete: SetNull)
    await db.user.delete({ where: { id: ephemeral_id } });
  });

  afterAll(async () => {
    if (orphan_ing_id) await db.ingredient.deleteMany({ where: { id: orphan_ing_id } });
  });

  it("orphan ingredient still exists with null created_by", async () => {
    const ing = await db.ingredient.findUnique({ where: { id: orphan_ing_id } });
    expect(ing).not.toBeNull();
    expect(ing!.created_by).toBeNull();
  });

  it("200: orphan ingredient still publicly readable", async () => {
    const { status } = await request(app).get(`${BASE}/${orphan_ing_id}`);
    expect(status).toBe(StatusCodes.OK);
  });

  it("403: deleted user's JWT cannot update the orphan ingredient", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${orphan_ing_id}`)
      .set(authHeader(ephemeral_token))
      .send({ name: "Ghost Edit" });
    // auth_middleware passes (JWT still valid), but onlyAdmin rejects non-admin → 403
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("403: another user cannot update the orphan ingredient", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${orphan_ing_id}`)
      .set(authHeader(user_token))
      .send({ name: "Stolen" });
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("202: admin can update the orphan ingredient", async () => {
    const { status } = await request(app)
      .put(`${BASE}/${orphan_ing_id}`)
      .set(authHeader(admin_token))
      .send({ name: "Admin Rescues" });
    expect(status).toBe(StatusCodes.ACCEPTED);
  });

  it("403: deleted user's JWT cannot delete the orphan ingredient", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${orphan_ing_id}`)
      .set(authHeader(ephemeral_token));
    expect(status).toBe(StatusCodes.FORBIDDEN);
  });

  it("202: admin can delete the orphan ingredient", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/${orphan_ing_id}`)
      .set(authHeader(admin_token));
    expect(status).toBe(StatusCodes.ACCEPTED);
    orphan_ing_id = "";
  });
});
