import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import request from "supertest";
import { StatusCodes } from "http-status-codes";
import { AccountStatus } from "../../../models/enums";
import { app } from "../../../app";
import { db } from "../../../lib/db";

const BASE = "/api/users";
const AUTH_BASE = "/api/auth";

const USER = { email: "user@app.com", password: "User@123456" };

async function login(credentials = USER) {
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

beforeAll(async () => {
  const auth = await login(USER);
  user_token = auth.access_token;
});

// --- GET /me -----------------------------------------------------------------

describe("GET /users/me", () => {
  it("200: returns the authenticated user's profile", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/me`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.data.email).toBe(USER.email);
    expect(body.data.id).toBeString();
    expect(body.data.profile).toBeDefined();
    expect(body.data.profile.name).toBeString();
    expect(typeof body.data.profile.age).toBe("number");
    expect(body.data.profile.height).toBeDefined();
    expect(body.data.profile.weight).toBeDefined();
    expect(body.data.profile).not.toHaveProperty("image_key");
    expect(
      body.data.profile.image_url === null ||
        typeof body.data.profile.image_url === "string",
    ).toBeTrue();
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app).get(`${BASE}/me`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("401: invalid token returns unauthorized", async () => {
    const { status } = await request(app)
      .get(`${BASE}/me`)
      .set(authHeader("invalid.token.here"));
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- PUT /me/profile ----------------------------------------------------------

describe("PUT /users/me/profile", () => {
  it("200: updates profile fields and returns updated profile", async () => {
    const { status, body } = await request(app)
      .put(`${BASE}/me/profile`)
      .set(authHeader(user_token))
      .send({ name: "Updated Name", weight: 65 });

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.data.profile.name).toBe("Updated Name");
    expect(body.data.profile.weight).toBe(65);
  });

  it("200: partial update only changes provided fields", async () => {
    const before = await request(app)
      .get(`${BASE}/me`)
      .set(authHeader(user_token));
    const original_height = before.body.data.profile.height;

    const { status, body } = await request(app)
      .put(`${BASE}/me/profile`)
      .set(authHeader(user_token))
      .send({ weight: 63 });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.profile.height).toBe(original_height);
    expect(body.data.profile.weight).toBe(63);
  });

  it("200: updates activity_level", async () => {
    const { status, body } = await request(app)
      .put(`${BASE}/me/profile`)
      .set(authHeader(user_token))
      .send({ activity_level: "MODERATELY_ACTIVE" });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.profile.activity_level).toBe("MODERATELY_ACTIVE");
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app)
      .put(`${BASE}/me/profile`)
      .send({ name: "Hacker" });
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- GET /me/settings ---------------------------------------------------------

describe("GET /users/me/settings", () => {
  it("200: returns current settings", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/me/settings`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(typeof body.data.notifications_enabled).toBe("boolean");
    expect(typeof body.data.meal_reminders_enabled).toBe("boolean");
    expect(typeof body.data.water_reminder_enabled).toBe("boolean");
    expect(body.data.breakfast_time).toBeString();
    expect(body.data.lunch_time).toBeString();
    expect(body.data.dinner_time).toBeString();
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app).get(`${BASE}/me/settings`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- PATCH /me/settings -------------------------------------------------------

describe("PATCH /users/me/settings", () => {
  it("200: updates reminder flags", async () => {
    const { status, body } = await request(app)
      .patch(`${BASE}/me/settings`)
      .set(authHeader(user_token))
      .send({
        meal_reminders_enabled: false,
        notifications_enabled: true,
        water_reminder_enabled: true,
      });

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.data.settings.meal_reminders_enabled).toBe(false);
    expect(body.data.settings.notifications_enabled).toBe(true);
    expect(body.data.settings.water_reminder_enabled).toBe(true);
  });

  it("400: rejects non-boolean meal_reminders_enabled", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/me/settings`)
      .set(authHeader(user_token))
      .send({ meal_reminders_enabled: "yes" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("200: updates meal times in valid HH:MM format", async () => {
    const { status, body } = await request(app)
      .patch(`${BASE}/me/settings`)
      .set(authHeader(user_token))
      .send({
        breakfast_time: "08:30",
        lunch_time: "13:00",
        dinner_time: "19:45",
      });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.settings.breakfast_time).toBe("08:30");
    expect(body.data.settings.lunch_time).toBe("13:00");
    expect(body.data.settings.dinner_time).toBe("19:45");
  });

  it("400: rejects invalid breakfast_time format", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/me/settings`)
      .set(authHeader(user_token))
      .send({ breakfast_time: "8:30am" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: rejects out-of-range hour in lunch_time", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/me/settings`)
      .set(authHeader(user_token))
      .send({ lunch_time: "25:00" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: rejects out-of-range minutes in dinner_time", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/me/settings`)
      .set(authHeader(user_token))
      .send({ dinner_time: "19:60" });

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/me/settings`)
      .send({ breakfast_reminder: true });
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- GET /me/allergies --------------------------------------------------------

describe("GET /users/me/allergies", () => {
  it("200: returns allergies array", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/me/allergies`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.data.allergies).toBeArray();
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app).get(`${BASE}/me/allergies`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- POST /me/allergies -------------------------------------------------------

describe("POST /users/me/allergies", () => {
  let gluten_id: string;
  let dairy_id: string;

  beforeAll(async () => {
    const [gluten, dairy] = await Promise.all([
      db.allergy.findUnique({ where: { name: "Gluten" } }),
      db.allergy.findUnique({ where: { name: "Dairy" } }),
    ]);
    gluten_id = gluten!.id;
    dairy_id = dairy!.id;

    // Clean up in case a previous run left stale data
    await db.userAllergy.deleteMany({
      where: {
        allergy_id: { in: [gluten_id, dairy_id] },
        user_id: (await db.user.findUnique({ where: { email: USER.email } }))!
          .id,
      },
    });
  });

  afterAll(async () => {
    const user = await db.user.findUnique({ where: { email: USER.email } });
    await db.userAllergy.deleteMany({
      where: { allergy_id: { in: [gluten_id, dairy_id] }, user_id: user!.id },
    });
  });

  it("200: adds an allergy with default severity", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/me/allergies`)
      .set(authHeader(user_token))
      .send({ allergy_id: gluten_id });

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.data.allergy.name).toBe("Gluten");
  });

  it("200: adds an allergy with explicit severity", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/me/allergies`)
      .set(authHeader(user_token))
      .send({ allergy_id: dairy_id, severity: "HIGH" });

    expect(status).toBe(StatusCodes.OK);
    expect(body.data.severity).toBe("HIGH");
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app)
      .post(`${BASE}/me/allergies`)
      .send({ allergy_id: gluten_id });
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("404: non-existent allergy_id returns not found, not a raw FK error", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/me/allergies`)
      .set(authHeader(user_token))
      .send({ allergy_id: "clnonexistentallergyid" });

    expect(status).toBe(StatusCodes.NOT_FOUND);
    expect(body.success).toBeFalse();
    expect(body.message).toContain("clnonexistentallergyid");
  });
});

// --- DELETE /me/allergies/:allergy_id -----------------------------------------

describe("DELETE /users/me/allergies/:allergy_id", () => {
  let nuts_id: string;

  beforeAll(async () => {
    const nuts = await db.allergy.findUnique({ where: { name: "Nuts" } });
    nuts_id = nuts!.id;

    const user = await db.user.findUnique({ where: { email: USER.email } });
    await db.userAllergy.upsert({
      where: { user_id_allergy_id: { user_id: user!.id, allergy_id: nuts_id } },
      update: {},
      create: { user_id: user!.id, allergy_id: nuts_id },
    });
  });

  it("200: deletes an existing allergy", async () => {
    const { status, body } = await request(app)
      .delete(`${BASE}/me/allergies/${nuts_id}`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.message).toMatch(new RegExp(nuts_id));
  });

  it("404: deleting non-existent allergy returns not found", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/me/allergies/${nuts_id}`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app).delete(
      `${BASE}/me/allergies/${nuts_id}`,
    );
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- PUT /me/avatar -----------------------------------------------------------

describe("PUT /users/me/avatar", () => {
  it("200: uploads a valid JPEG image and returns image_url", async () => {
    // 1x1 white JPEG
    const minimalJpeg = Buffer.from(
      "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8U" +
        "HRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgN" +
        "DRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIy" +
        "MjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAA" +
        "AAAAAAAAAAAAAAAAAP/EABQBAQAAAAAAAAAAAAAAAAAAAAD/xAAUEQEAAAAAAAAAAAAAAAAA" +
        "AAAA/9oADAMBAAIRAxEAPwCwABmX/9k=",
      "base64",
    );

    const { status, body } = await request(app)
      .put(`${BASE}/me/avatar`)
      .set(authHeader(user_token))
      .attach("image", minimalJpeg, {
        filename: "avatar.jpg",
        contentType: "image/jpeg",
      });

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(typeof body.data.image_url).toBe("string");
  });

  it("400: missing file returns bad request", async () => {
    const { status } = await request(app)
      .put(`${BASE}/me/avatar`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app).put(`${BASE}/me/avatar`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- DELETE /me/avatar ---------------------------------------------------------

describe("DELETE /users/me/avatar", () => {
  it("200: deletes an existing avatar", async () => {
    const { status, body } = await request(app)
      .delete(`${BASE}/me/avatar`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
  });

  it("404: deleting when no avatar exists returns not found", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/me/avatar`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app).delete(`${BASE}/me/avatar`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- GET /me/preferences ------------------------------------------------------

describe("GET /users/me/preferences", () => {
  it("200: returns preferences array", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/me/preferences`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.data).toBeArray();
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app).get(`${BASE}/me/preferences`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- POST /me/preferences -----------------------------------------------------

describe("POST /users/me/preferences", () => {
  let ingredient_id: string;

  beforeAll(async () => {
    const type = await db.ingredientType.findFirst();
    const ingredient = await db.ingredient.create({
      data: {
        name: `PrefTestIng-${Date.now()}`,
        protein_per_100g: 5,
        fat_per_100g: 2,
        carbs_per_100g: 10,
        calories_per_100g: 77,
        ingredient_type_id: type!.id,
      },
    });
    ingredient_id = ingredient.id;
  });

  afterAll(async () => {
    const user = await db.user.findUnique({ where: { email: USER.email } });
    await db.userIngredientPreference.deleteMany({
      where: { ingredient_id, user_id: user!.id },
    });
    await db.ingredient.delete({ where: { id: ingredient_id } });
  });

  it("200: adds a disliked ingredient preference", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/me/preferences`)
      .set(authHeader(user_token))
      .send({ ingredient_id, is_disliked: true });

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.data.ingredient_id).toBe(ingredient_id);
    expect(body.data.is_disliked).toBe(true);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app)
      .post(`${BASE}/me/preferences`)
      .send({ ingredient_id, is_disliked: false });
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});

// --- DELETE /me/preferences/:ingredient_id ------------------------------------

describe("DELETE /users/me/preferences/:ingredient_id", () => {
  let ingredient_id: string;

  beforeAll(async () => {
    const type = await db.ingredientType.findFirst();
    const ingredient = await db.ingredient.create({
      data: {
        name: `PrefDeleteIng-${Date.now()}`,
        protein_per_100g: 8,
        fat_per_100g: 3,
        carbs_per_100g: 12,
        calories_per_100g: 99,
        ingredient_type_id: type!.id,
      },
    });
    ingredient_id = ingredient.id;

    const user = await db.user.findUnique({ where: { email: USER.email } });
    await db.userIngredientPreference.create({
      data: { user_id: user!.id, ingredient_id, is_disliked: false },
    });
  });

  afterAll(async () => {
    const user = await db.user.findUnique({ where: { email: USER.email } });
    await db.userIngredientPreference.deleteMany({
      where: { ingredient_id, user_id: user!.id },
    });
    await db.ingredient.delete({ where: { id: ingredient_id } });
  });

  it("200: removes a preference", async () => {
    const { status, body } = await request(app)
      .delete(`${BASE}/me/preferences/${ingredient_id}`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.message).toMatch(/removed/i);
  });

  it("200: deleting an already-removed preference still returns OK", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/me/preferences/${ingredient_id}`)
      .set(authHeader(user_token));

    expect(status).toBe(StatusCodes.OK);
  });

  it("401: missing token returns unauthorized", async () => {
    const { status } = await request(app).delete(
      `${BASE}/me/preferences/${ingredient_id}`,
    );
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });
});
