// Stress test — ramp well beyond expected load to find the breaking point.
// Tracks error rate and latency degradation as VU count rises.
//
// Run: k6 run k6_tests/stress.js
//
// Expected behavior:
//   • p(95) latency climbs but stays <2 s until ~200 VUs
//   • error rate stays <5% until the server saturates
//   • Look for the VU count where errors spike — that's your limit

import http from "k6/http";
import { check, sleep } from "k6";
import { Rate, Trend } from "k6/metrics";
import { BASE_URL, login, authParams, jsonParams, pick } from "./helpers.js";

const errorRate = new Rate("stress_errors");
const writeLatency = new Trend("write_latency", true);

export const options = {
  stages: [
    { duration: "30s", target: 50 },
    { duration: "1m", target: 100 },
    { duration: "1m", target: 200 },
    { duration: "1m", target: 350 },
    { duration: "1m", target: 500 },
    { duration: "1m", target: 600 },
    { duration: "1m", target: 700 },
    { duration: "1m", target: 800 },
    { duration: "1m", target: 900 },
    { duration: "1m", target: 1000 },
    { duration: "30s", target: 0 },
  ],
  thresholds: {
    // Intentionally lenient — we're looking for the cliff, not enforcing SLAs
    http_req_duration: ["p(95)<5000"],
    http_req_failed: ["rate<0.20"],
    stress_errors: ["rate<0.20"],
  },
};

export function setup() {
  const auth = login("user@app.com", "User@123456");
  if (!auth) throw new Error("Stress setup: login failed");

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

  return { token: auth.access_token, meal_ids, ingredient_ids };
}

export default function (data) {
  const { token, meal_ids, ingredient_ids } = data;
  const p = authParams(token);

  // Weighted random selection matching realistic traffic distribution:
  //   60% public reads, 25% authed reads, 15% writes
  const roll = Math.random();

  if (roll < 0.35) {
    // Public meal list
    const res = http.get(`${BASE_URL}/meals?page=1&limit=20`, jsonParams());
    errorRate.add(res.status !== 200 ? 1 : 0);
    check(res, { "GET /meals < 500": (r) => r.status < 500 });
  } else if (roll < 0.50) {
    // Public meal detail
    if (meal_ids.length > 0) {
      const res = http.get(`${BASE_URL}/meals/${pick(meal_ids)}`, jsonParams());
      errorRate.add(res.status !== 200 ? 1 : 0);
      check(res, { "GET /meals/:id < 500": (r) => r.status < 500 });
    }
  } else if (roll < 0.60) {
    // Ingredient list
    const res = http.get(`${BASE_URL}/ingredients?limit=20`, jsonParams());
    errorRate.add(res.status !== 200 ? 1 : 0);
    check(res, { "GET /ingredients < 500": (r) => r.status < 500 });
  } else if (roll < 0.70) {
    // Health
    const res = http.get(`${BASE_URL}/health`, jsonParams());
    errorRate.add(res.status !== 200 ? 1 : 0);
    check(res, { "GET /health < 500": (r) => r.status < 500 });
  } else if (roll < 0.80) {
    // Authed: profile
    const res = http.get(`${BASE_URL}/users/me`, p);
    errorRate.add(res.status !== 200 ? 1 : 0);
    check(res, { "GET /users/me < 500": (r) => r.status < 500 });
  } else if (roll < 0.88) {
    // Authed: daily log
    const today = new Date().toISOString().split("T")[0];
    const res = http.get(`${BASE_URL}/logs/${today}`, p);
    errorRate.add(res.status >= 500 ? 1 : 0);
    check(res, { "GET /logs/:date < 500": (r) => r.status < 500 });
  } else if (roll < 0.94) {
    // Authed: analytics
    const res = http.get(`${BASE_URL}/analytics/stats`, p);
    errorRate.add(res.status !== 200 ? 1 : 0);
    check(res, { "GET /analytics/stats < 500": (r) => r.status < 500 });
  } else {
    // Write: water log (cheapest write, representative of write throughput)
    const today = new Date().toISOString().split("T")[0];
    const start = Date.now();
    const res = http.post(
      `${BASE_URL}/logs/${today}/water`,
      JSON.stringify({ water_ml: 250 }),
      p
    );
    writeLatency.add(Date.now() - start);
    errorRate.add(res.status >= 400 ? 1 : 0);
    check(res, {
      "POST /logs/water < 500": (r) => r.status < 500,
    });
  }

  // Minimal think time under stress to maximize pressure
  sleep(Math.random() * 0.3);
}
