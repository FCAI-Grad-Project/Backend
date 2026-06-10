// Load test — realistic multi-scenario test simulating concurrent user types.
//
// Scenarios:
//   health_check        — continuous health polling (2 VUs)
//   public_browse       — unauthenticated meal/ingredient browsing (ramps to 60 VUs)
//   authenticated_user  — full logged-in user workflow (ramps to 25 VUs)
//   write_operations    — create meals, log food & water (ramps to 10 VUs)
//   admin_panel         — admin dashboard access (2 VUs)
//
// Run:       k6 run k6_tests/test.js
// Override:  BASE_URL=https://staging.example.com k6 run k6_tests/test.js

import http from "k6/http";
import { check, group, sleep } from "k6";
import { Rate } from "k6/metrics";
import {
  BASE_URL,
  login,
  authParams,
  jsonParams,
  todayDate,
  randomMealPayload,
  pick,
} from "./helpers.js";

const failRate = new Rate("check_failures");

// --- Options ----------------------------------------------------------------

export const options = {
  scenarios: {
    health_check: {
      executor: "constant-vus",
      exec: "healthCheck",
      vus: 2,
      duration: "5m",
      tags: { scenario: "health" },
    },

    public_browse: {
      executor: "ramping-vus",
      exec: "publicBrowse",
      stages: [
        { duration: "30s", target: 15 },
        { duration: "2m", target: 40 },
        { duration: "1m", target: 60 },
        { duration: "30s", target: 0 },
      ],
      tags: { scenario: "public" },
    },

    authenticated_user: {
      executor: "ramping-vus",
      exec: "authenticatedUser",
      startTime: "30s",
      stages: [
        { duration: "1m", target: 10 },
        { duration: "2m", target: 25 },
        { duration: "1m", target: 0 },
      ],
      tags: { scenario: "authenticated" },
    },

    write_operations: {
      executor: "ramping-vus",
      exec: "writeOps",
      startTime: "1m",
      stages: [
        { duration: "1m", target: 5 },
        { duration: "2m", target: 10 },
        { duration: "30s", target: 0 },
      ],
      tags: { scenario: "write" },
    },

    admin_panel: {
      executor: "constant-vus",
      exec: "adminPanel",
      vus: 2,
      duration: "5m",
      tags: { scenario: "admin" },
    },
  },

  thresholds: {
    // Global
    http_req_duration: ["p(95)<1500", "p(99)<3000"],
    http_req_failed: ["rate<0.05"],
    check_failures: ["rate<0.10"],
    // Per-scenario (tagged)
    "http_req_duration{scenario:health}": ["p(95)<150"],
    "http_req_duration{scenario:public}": ["p(95)<600"],
    "http_req_duration{scenario:authenticated}": ["p(95)<1000"],
    "http_req_duration{scenario:write}": ["p(95)<2000"],
    "http_req_duration{scenario:admin}": ["p(95)<1000"],
  },
};

// --- Setup --------------------------------------------------------------------
// Runs once before all scenarios. Returns shared data injected into every VU.

export function setup() {
  const userAuth = login("user@app.com", "User@123456");
  const adminAuth = login("admin@app.com", "Admin@123456");

  if (!userAuth || !adminAuth) {
    throw new Error("Setup failed: could not authenticate seed users. Is the server running?");
  }

  const mealsRes = http.get(`${BASE_URL}/meals?limit=10`, jsonParams());
  const meal_ids =
    mealsRes.status === 200
      ? (mealsRes.json("data.meals") || []).map((m) => m.id).filter(Boolean)
      : [];

  const ingRes = http.get(`${BASE_URL}/ingredients?limit=10`, jsonParams());
  const ingredient_ids =
    ingRes.status === 200
      ? (ingRes.json("data.ingredients") || []).map((i) => i.id).filter(Boolean)
      : [];

  console.log(
    `Setup complete — meals: ${meal_ids.length}, ingredients: ${ingredient_ids.length}`
  );

  return {
    user_token: userAuth.access_token,
    user_refresh: userAuth.refresh_token,
    admin_token: adminAuth.access_token,
    meal_ids,
    ingredient_ids,
  };
}

// --- Scenario: Health Check -------------------------------------------------

export function healthCheck() {
  group("health", () => {
    const endpoints = ["/health", "/health/db", "/health/redis"];

    endpoints.forEach((path) => {
      const res = http.get(`${BASE_URL}${path}`, jsonParams());
      const ok = check(res, {
        [`${path} → 200`]: (r) => r.status === 200,
        [`${path} < 200ms`]: (r) => r.timings.duration < 200,
      });
      failRate.add(ok ? 0 : 1);
    });
  });

  sleep(3);
}

// --- Scenario: Public Browse ------------------------------------------------

export function publicBrowse(data) {
  const { meal_ids, ingredient_ids } = data;

  group("public_browse", () => {
    // Paginated meal listing
    const page = Math.floor(Math.random() * 3) + 1;
    const mealsRes = http.get(`${BASE_URL}/meals?page=${page}&limit=20`, jsonParams());
    failRate.add(
      check(mealsRes, { "GET /meals → 200": (r) => r.status === 200 }) ? 0 : 1
    );

    sleep(0.4);

    // Meal detail
    if (meal_ids.length > 0) {
      const res = http.get(`${BASE_URL}/meals/${pick(meal_ids)}`, jsonParams());
      failRate.add(
        check(res, { "GET /meals/:id → 200": (r) => r.status === 200 }) ? 0 : 1
      );
    }

    sleep(0.4);

    // Search
    const terms = ["chicken", "rice", "pasta", "salad", "beef", "fish", "egg"];
    const searchRes = http.get(
      `${BASE_URL}/meals?search=${pick(terms)}&limit=10`,
      jsonParams()
    );
    check(searchRes, { "GET /meals?search → 200": (r) => r.status === 200 });

    sleep(0.4);

    // Ingredient listing
    const ingRes = http.get(`${BASE_URL}/ingredients?page=1&limit=20`, jsonParams());
    failRate.add(
      check(ingRes, { "GET /ingredients → 200": (r) => r.status === 200 }) ? 0 : 1
    );

    sleep(0.4);

    // Ingredient detail
    if (ingredient_ids.length > 0) {
      const res = http.get(
        `${BASE_URL}/ingredients/${pick(ingredient_ids)}`,
        jsonParams()
      );
      check(res, { "GET /ingredients/:id → 200": (r) => r.status === 200 });
    }

    // Tags (less frequent)
    if (Math.random() < 0.3) {
      const tagsRes = http.get(`${BASE_URL}/meals/tag`, jsonParams());
      check(tagsRes, { "GET /meals/tag → 200": (r) => r.status === 200 });
    }
  });

  sleep(Math.random() * 2 + 1);
}

// --- Scenario: Authenticated User -------------------------------------------

export function authenticatedUser(data) {
  const { user_token, meal_ids, ingredient_ids } = data;

  if (!user_token) return;

  const p = authParams(user_token);
  const today = todayDate();

  group("authenticated_user", () => {
    // Core profile + goals
    check(http.get(`${BASE_URL}/users/me`, p), {
      "GET /users/me → 200": (r) => r.status === 200,
    });

    sleep(0.3);

    check(http.get(`${BASE_URL}/users/me/goals`, p), {
      "GET /users/me/goals → 200": (r) => r.status === 200,
    });

    sleep(0.3);

    // Daily log
    const logRes = http.get(`${BASE_URL}/logs/${today}`, p);
    failRate.add(
      check(logRes, {
        "GET /logs/:date → 200 or 404": (r) =>
          r.status === 200 || r.status === 404,
      })
        ? 0
        : 1
    );

    sleep(0.3);

    // Analytics
    check(http.get(`${BASE_URL}/analytics/stats`, p), {
      "GET /analytics/stats → 200": (r) => r.status === 200,
    });

    sleep(0.3);

    // Water intake
    check(http.get(`${BASE_URL}/logs/${today}/water`, p), {
      "GET /logs/:date/water → 200 or 404": (r) =>
        r.status === 200 || r.status === 404,
    });

    // Lower-frequency actions
    if (Math.random() < 0.4) {
      check(http.get(`${BASE_URL}/meals/favorites`, p), {
        "GET /meals/favorites → 200": (r) => r.status === 200,
      });
      sleep(0.2);
    }

    if (Math.random() < 0.3) {
      check(http.get(`${BASE_URL}/meals/history`, p), {
        "GET /meals/history → 200": (r) => r.status === 200,
      });
      sleep(0.2);
    }

    if (Math.random() < 0.2) {
      check(http.get(`${BASE_URL}/chat/sessions`, p), {
        "GET /chat/sessions → 200": (r) => r.status === 200,
      });
      sleep(0.2);
    }

    if (Math.random() < 0.2) {
      check(http.get(`${BASE_URL}/users/me/settings`, p), {
        "GET /users/me/settings → 200": (r) => r.status === 200,
      });
    }

    if (Math.random() < 0.2) {
      check(http.get(`${BASE_URL}/users/me/goals/status`, p), {
        "GET /users/me/goals/status → 200": (r) => r.status === 200,
      });
    }

    // Occasional: browse meals while authenticated (optional auth endpoint)
    if (Math.random() < 0.3 && meal_ids.length > 0) {
      const res = http.get(`${BASE_URL}/meals/${pick(meal_ids)}`, p);
      check(res, { "GET /meals/:id (authed) → 200": (r) => r.status === 200 });
    }
  });

  sleep(Math.random() * 2 + 1);
}

// --- Scenario: Write Operations ----------------------------------------------

export function writeOps(data) {
  const { user_token, meal_ids } = data;

  if (!user_token) return;

  const p = authParams(user_token);
  const today = todayDate();

  group("write_ops", () => {
    // Log water (field is water_ml, not amount_ml)
    const waterRes = http.post(
      `${BASE_URL}/logs/${today}/water`,
      JSON.stringify({ water_ml: 200 + Math.floor(Math.random() * 300) }),
      p
    );
    failRate.add(
      check(waterRes, {
        "POST /logs/:date/water → 200": (r) => r.status === 200,
      })
        ? 0
        : 1
    );

    sleep(0.5);

    // Log a meal entry, then delete it to keep the DB clean (requires meal_type; returns 202)
    if (meal_ids.length > 0) {
      const logRes = http.post(
        `${BASE_URL}/logs/${today}/meals`,
        JSON.stringify({ meal_id: pick(meal_ids), servings: 1, meal_type: "LUNCH" }),
        p
      );
      const logged = check(logRes, {
        "POST /logs/:date/meals → 202": (r) => r.status === 202,
      });

      if (logged) {
        const entryId = logRes.json("data.id");
        if (entryId) {
          sleep(0.3);
          http.del(`${BASE_URL}/logs/${today}/meals/${entryId}`, null, p);
        }
      }
    }

    sleep(0.5);

    // Create a meal (30% of write VUs per iteration) then delete it
    if (Math.random() < 0.3) {
      const createRes = http.post(
        `${BASE_URL}/meals`,
        JSON.stringify(randomMealPayload()),
        p
      );
      check(createRes, { "POST /meals → 201": (r) => r.status === 201 });

      if (createRes.status === 201) {
        const newId = createRes.json("data.id");
        if (newId) {
          sleep(0.3);
          http.del(`${BASE_URL}/meals/${newId}`, null, p);
        }
      }
    }

    // Occasionally toggle a meal favorite
    if (Math.random() < 0.2 && meal_ids.length > 0) {
      const meal_id = pick(meal_ids);
      http.post(`${BASE_URL}/meals/${meal_id}/favorites`, null, p);
      sleep(0.2);
      http.del(`${BASE_URL}/meals/${meal_id}/favorites`, null, p);
    }
  });

  sleep(Math.random() * 3 + 2);
}

// --- Scenario: Admin Panel ---------------------------------------------------

export function adminPanel(data) {
  const { admin_token } = data;

  if (!admin_token) return;

  const p = authParams(admin_token);

  group("admin_panel", () => {
    check(http.get(`${BASE_URL}/admin/stats`, p), {
      "GET /admin/stats → 200": (r) => r.status === 200,
    });

    sleep(0.5);

    check(http.get(`${BASE_URL}/admin/users?page=1&limit=20`, p), {
      "GET /admin/users → 200": (r) => r.status === 200,
    });

    sleep(0.5);

    check(http.get(`${BASE_URL}/admin/meals/pending`, p), {
      "GET /admin/meals/pending → 200": (r) => r.status === 200,
    });

    sleep(0.5);

    if (Math.random() < 0.4) {
      check(http.get(`${BASE_URL}/admin/analytics/user-growth`, p), {
        "GET /admin/analytics/user-growth → 200": (r) => r.status === 200,
      });
      sleep(0.3);
    }

    if (Math.random() < 0.3) {
      check(http.get(`${BASE_URL}/admin/analytics/meal-distribution`, p), {
        "GET /admin/analytics/meal-distribution → 200": (r) => r.status === 200,
      });
      sleep(0.3);
    }

    if (Math.random() < 0.3) {
      check(http.get(`${BASE_URL}/admin/reports`, p), {
        "GET /admin/reports → 200": (r) => r.status === 200,
      });
    }
  });

  sleep(Math.random() * 4 + 2);
}
