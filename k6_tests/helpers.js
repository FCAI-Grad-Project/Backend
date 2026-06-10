// Shared utilities for k6 load tests

import http from "k6/http";
import { check } from "k6";

export const BASE_URL = __ENV.BASE_URL || "http://localhost:3000/api";

export function login(email, password) {
  const res = http.post(
    `${BASE_URL}/auth/login`,
    JSON.stringify({ email, password }),
    { headers: { "Content-Type": "application/json" } }
  );

  const ok = check(res, {
    [`login(${email}) → 200`]: (r) => r.status === 200,
  });

  if (!ok) {
    console.error(`Login failed for ${email}: ${res.status} — ${res.body.slice(0, 200)}`);
    return null;
  }

  return {
    access_token: res.json("data.access_token"),
    refresh_token: res.json("data.refresh_token"),
  };
}

export function authParams(token) {
  return {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
  };
}

export function jsonParams() {
  return { headers: { "Content-Type": "application/json" } };
}

export function todayDate() {
  return new Date().toISOString().split("T")[0];
}

export function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function randomMealPayload() {
  return {
    name: `K6 Meal ${Date.now()}`,
    type: pick(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]),
    protein_grams: Math.floor(Math.random() * 45) + 5,
    carb_grams: Math.floor(Math.random() * 70) + 10,
    fat_grams: Math.floor(Math.random() * 25) + 2,
    serving_size: 200 + Math.floor(Math.random() * 300),
    serving_unit: "g",
    estimated_time_to_prepare_min: 10 + Math.floor(Math.random() * 50),
  };
}
