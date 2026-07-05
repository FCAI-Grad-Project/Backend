/**
 * One-off: attach the 103 images in "data/Meal_Recipes Images" to their
 * matching seeded meals (data/meal_recipes.json), via the existing
 * POST /api/meals/:meal_id/photo endpoint (uploads to the MEAL_BUCKET on MinIO).
 *
 * Requires the API server to be running locally.
 * Run:  bun scripts/attach_meal_images.ts
 */
import "dotenv/config";
import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "admin@app.com";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "Admin@123456";

const {
  POSTGRES_USER,
  POSTGRES_PASSWORD,
  POSTGRES_HOST = "localhost",
  POSTGRES_PORT = "5432",
  POSTGRES_DB,
} = process.env;
const connectionString = `postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@${POSTGRES_HOST}:${POSTGRES_PORT}/${POSTGRES_DB}`;
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const IMAGES_DIR = path.resolve("data", "Meal_Recipes Images");

// Filenames that don't normalize to an exact match against their meal name.
const MANUAL_OVERRIDES: Record<string, string> = {
  "08_Shish_Tawook.jpg": "Shish Tawook (Chicken Skewers)",
  "DarkChocolate-CoveredAlmonds.webp": "Dark Chocolate-Covered Almonds",
  "Greek_Yogurt_with_Honey_and_Nuts_y2lrkl.webp": "Greek Yogurt with Honey and Nuts",
};

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/^\d+[_\s]*/, "")
    .replace(/[()&]/g, " ")
    .replace(/[_-]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function mimeTypeFor(file: string): string {
  const ext = path.extname(file).toLowerCase();
  switch (ext) {
    case ".jpg":
    case ".jpeg":
    case ".jfif":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".png":
      return "image/png";
    default:
      return "application/octet-stream";
  }
}

async function main() {
  const mealNames: string[] = JSON.parse(
    fs.readFileSync(path.resolve("data", "meal_recipes.json"), "utf-8"),
  ).map((m: { name: string }) => m.name);

  const files = fs.readdirSync(IMAGES_DIR);

  const fileByNorm = new Map(files.map((f) => [normalize(f), f]));
  const pairs: { meal: string; file: string }[] = [];
  const unmatched: string[] = [];

  for (const meal of mealNames) {
    const override = Object.entries(MANUAL_OVERRIDES).find(([, m]) => m === meal);
    const file = override ? override[0] : fileByNorm.get(normalize(meal));
    if (!file) {
      unmatched.push(meal);
      continue;
    }
    pairs.push({ meal, file });
  }

  if (unmatched.length) {
    console.error(`❌ ${unmatched.length} meals have no matching image:`);
    unmatched.forEach((m) => console.error(`   - ${m}`));
    process.exit(1);
  }
  console.log(`✅ Matched all ${pairs.length} meals to images`);

  // --- Login as admin ---------------------------------------------------
  const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (!loginRes.ok) {
    throw new Error(`Login failed: ${loginRes.status} ${await loginRes.text()}`);
  }
  const { data } = await loginRes.json();
  const token: string = data.access_token;
  console.log(`✅ Logged in as ${ADMIN_EMAIL}`);

  // --- Upload each image --------------------------------------------------
  let uploaded = 0;
  let failed = 0;
  for (const { meal, file } of pairs) {
    const dbMeal = await prisma.meal.findFirst({ where: { name: meal } });
    if (!dbMeal) {
      console.error(`⚠️  meal "${meal}" not found in DB, skipping`);
      failed++;
      continue;
    }

    const filePath = path.join(IMAGES_DIR, file);
    const buffer = fs.readFileSync(filePath);
    const form = new FormData();
    form.append("file", new Blob([buffer], { type: mimeTypeFor(file) }), file);

    const res = await fetch(`${BASE_URL}/api/meals/${dbMeal.id}/photo`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });

    if (!res.ok) {
      console.error(`❌ ${meal}: ${res.status} ${await res.text()}`);
      failed++;
      continue;
    }
    uploaded++;
    process.stdout.write(`  Uploaded: ${uploaded}/${pairs.length}\r`);
  }

  console.log(`\n✅ ${uploaded} images uploaded, ${failed} failed`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
