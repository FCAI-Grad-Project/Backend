// Smoke test — 1 VU, 1 iteration. Verifies every major endpoint returns
// the expected status code before running heavier tests.
//
// Run: k6 run k6_tests/smoke.js

import http from "k6/http";
import { check, group } from "k6";
import {
  BASE_URL,
  login,
  authParams,
  jsonParams,
  todayDate,
  randomMealPayload,
} from "./helpers.js";

export const options = {
  vus: 1,
  iterations: 1,
  thresholds: {
    checks: ["rate>0.95"],
    http_req_failed: ["rate<0.01"],
  },
};

export function setup() {
  const userAuth = login("user@app.com", "User@123456");
  const adminAuth = login("admin@app.com", "Admin@123456");

  if (!userAuth || !adminAuth) throw new Error("Smoke setup: auth failed");

  const mealsRes = http.get(`${BASE_URL}/meals?limit=2`, jsonParams());
  const meal_ids =
    mealsRes.status === 200
      ? (mealsRes.json("data.meals") || []).map((m) => m.id)
      : [];

  const ingRes = http.get(`${BASE_URL}/ingredients?limit=2`, jsonParams());
  const ingredient_ids =
    ingRes.status === 200
      ? (ingRes.json("data.ingredients") || []).map((i) => i.id)
      : [];

  return {
    user_token: userAuth.access_token,
    admin_token: adminAuth.access_token,
    meal_ids,
    ingredient_ids,
  };
}

export default function (data) {
  const { user_token, admin_token, meal_ids, ingredient_ids } = data;
  const up = authParams(user_token);
  const ap = authParams(admin_token);
  const today = todayDate();

  // -- Health ----------------------------------------------------------------

  group("health", () => {
    ["/health", "/health/db", "/health/redis", "/health/overall"].forEach((path) => {
      const res = http.get(`${BASE_URL}${path}`, jsonParams());
      check(res, { [`${path} → 200`]: (r) => r.status === 200 });
    });
  });

  // -- Public endpoints ------------------------------------------------------

  group("public", () => {
    check(http.get(`${BASE_URL}/meals`, jsonParams()), {
      "GET /meals → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/meals?search=chicken&limit=5`, jsonParams()), {
      "GET /meals?search → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/ingredients`, jsonParams()), {
      "GET /ingredients → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/meals/tag`, jsonParams()), {
      "GET /meals/tag → 200": (r) => r.status === 200,
    });

    if (meal_ids.length > 0) {
      check(http.get(`${BASE_URL}/meals/${meal_ids[0]}`, jsonParams()), {
        "GET /meals/:id → 200": (r) => r.status === 200,
      });
    }
    if (ingredient_ids.length > 0) {
      check(http.get(`${BASE_URL}/ingredients/${ingredient_ids[0]}`, jsonParams()), {
        "GET /ingredients/:id → 200": (r) => r.status === 200,
      });
    }
  });

  // -- Authenticated user ----------------------------------------------------

  group("user", () => {
    check(http.get(`${BASE_URL}/users/me`, up), {
      "GET /users/me → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/users/me/goals`, up), {
      "GET /users/me/goals → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/users/me/settings`, up), {
      "GET /users/me/settings → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/users/me/water-settings`, up), {
      "GET /users/me/water-settings → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/users/me/allergies`, up), {
      "GET /users/me/allergies → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/users/me/preferences`, up), {
      "GET /users/me/preferences → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/logs/${today}`, up), {
      "GET /logs/:date → 200 or 404": (r) => r.status === 200 || r.status === 404,
    });
    check(http.get(`${BASE_URL}/analytics/stats`, up), {
      "GET /analytics/stats → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/meals/favorites`, up), {
      "GET /meals/favorites → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/meals/history`, up), {
      "GET /meals/history → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/chat/sessions`, up), {
      "GET /chat/sessions → 200": (r) => r.status === 200,
    });
  });

  // -- Write endpoints -------------------------------------------------------

  group("write", () => {
    // Create a meal then delete it
    const createRes = http.post(
      `${BASE_URL}/meals`,
      JSON.stringify(randomMealPayload()),
      up
    );
    const created = check(createRes, {
      "POST /meals → 201": (r) => r.status === 201,
    });
    if (created) {
      const newId = createRes.json("data.id");
      if (newId) {
        const delRes = http.del(`${BASE_URL}/meals/${newId}`, null, up);
        check(delRes, { "DELETE /meals/:id → 202": (r) => r.status === 202 });
      }
    }

    // Log water (field is water_ml, not amount_ml)
    const waterRes = http.post(
      `${BASE_URL}/logs/${today}/water`,
      JSON.stringify({ water_ml: 250 }),
      up
    );
    check(waterRes, {
      "POST /logs/:date/water → 200": (r) => r.status === 200,
    });

    // Remove water (DELETE requires a body with water_ml)
    http.del(
      `${BASE_URL}/logs/${today}/water`,
      JSON.stringify({ water_ml: 250 }),
      up
    );

    // Log a meal entry then delete it (requires meal_type; returns 202)
    if (meal_ids.length > 0) {
      const logRes = http.post(
        `${BASE_URL}/logs/${today}/meals`,
        JSON.stringify({ meal_id: meal_ids[0], servings: 1, meal_type: "LUNCH" }),
        up
      );
      const logCreated = check(logRes, {
        "POST /logs/:date/meals → 202": (r) => r.status === 202,
      });
      if (logCreated) {
        const entryId = logRes.json("data.id");
        if (entryId) {
          http.del(`${BASE_URL}/logs/${today}/meals/${entryId}`, null, up);
        }
      }
    }
  });

  // -- Admin endpoints -------------------------------------------------------

  group("admin", () => {
    check(http.get(`${BASE_URL}/admin/stats`, ap), {
      "GET /admin/stats → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/admin/users?page=1&limit=10`, ap), {
      "GET /admin/users → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/admin/meals/pending`, ap), {
      "GET /admin/meals/pending → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/admin/allergies`, ap), {
      "GET /admin/allergies → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/admin/ingredient-types`, ap), {
      "GET /admin/ingredient-types → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/admin/analytics/user-growth`, ap), {
      "GET /admin/analytics/user-growth → 200": (r) => r.status === 200,
    });
    check(http.get(`${BASE_URL}/admin/reports`, ap), {
      "GET /admin/reports → 200": (r) => r.status === 200,
    });
  });
}
