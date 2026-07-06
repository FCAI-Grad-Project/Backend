import "dotenv/config";
import {
  PrismaClient,
  ActivityLevel,
  ProgressPace,
  CookingSkill,
  GoalType,
  DietaryType,
  Role,
  MealType,
} from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import fs from "fs";
import path from "path";

const {
  POSTGRES_USER,
  POSTGRES_PASSWORD,
  POSTGRES_HOST = "localhost",
  POSTGRES_PORT = "5432",
  POSTGRES_DB,
  POSTGRES_TEST_DB = "fitebite_test_db",
  ENV_TYPE,
} = process.env;

const baseUrl = `postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@${POSTGRES_HOST}:${POSTGRES_PORT}/${POSTGRES_DB}`;
const testUrl = `postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@${POSTGRES_HOST}:${POSTGRES_PORT}/${POSTGRES_TEST_DB}`;

const connectionString = ENV_TYPE === "testing" ? testUrl : baseUrl;

const pool = new PrismaPg({ connectionString: `${connectionString}` });
const prisma = new PrismaClient({ adapter: pool });

interface MealRecipeIngredient {
  name: string;
  quantity: number;
  unit: string;
}

interface MealRecipeEntry {
  name: string;
  type: string;
  serving_size: number;
  serving_unit: string;
  protein_grams: number;
  carb_grams: number;
  fat_grams: number;
  estimated_time_to_prepare_min: number;
  recipe_instructions: string;
  ingredients: MealRecipeIngredient[];
}

interface IngredientEntry {
  name: string;
  ingredient_type: string;
  emoji?: string;
  calories_per_100g: number;
  protein_per_100g: number;
  fat_per_100g: number;
  carbs_per_100g: number;
  fiber_per_100g: number;
  portions?: { unit: string; label: string; gram_weight: number }[];
}

interface ProductEntry extends IngredientEntry {
  barcode: string;
  brand: string | null;
}

interface EgyptianDishEntry extends IngredientEntry {
  base_unit_weight?: number;
}

interface FNDDSEntry extends IngredientEntry {
  base_unit_weight?: number;
}

const BATCH = 500;

async function insertInBatches<T extends object>(
  label: string,
  items: T[],
  mapper: (item: T) => object,
) {
  let inserted = 0;
  for (let i = 0; i < items.length; i += BATCH) {
    const chunk = items.slice(i, i + BATCH);
    const result = await prisma.ingredient.createMany({
      data: chunk.map(mapper) as any,
      skipDuplicates: true,
    });
    inserted += result.count;
    process.stdout.write(`  ${label}: ${i + chunk.length}/${items.length}\r`);
  }
  console.log(`✅ ${inserted} inserted from ${label}         `);
  return inserted;
}

async function main() {
  console.log("🌱 Seeding database...");

  // ----------------------------------------------------------------
  // 1. ADMIN USER
  // ----------------------------------------------------------------
  const adminPassword = await Bun.password.hash("Admin@123456");

  const admin = await prisma.user.upsert({
    where: { email: "admin@app.com" },
    update: {},
    create: {
      email: "admin@app.com",
      hashed_password: adminPassword,
      role: Role.ADMIN,
      account_status: "ACTIVE",
      profile: {
        create: {
          name: "Admin",
          gender: "MALE",
          date_of_birth: new Date("1990-01-01"),
          height: 175,
          weight: 75,
          activity_level: ActivityLevel.MODERATELY_ACTIVE,
          progress_pace: ProgressPace.BALANCED,
          cooking_skill: CookingSkill.INTERMEDIATE,
          time_zone: "UTC",
        },
      },
      settings: {
        create: {},
      },
      goals: {
        create: {
          daily_protein_target: 150,
          daily_carb_target: 250,
          daily_fat_target: 65,
          daily_calorie_target: 2185,
          goal_type: GoalType.MAINTAIN,
          dietary_type: DietaryType.BALANCED,
        },
      },
    },
  });
  console.log(`✅ Admin user: ${admin.email}`);

  // ----------------------------------------------------------------
  // 2. REGULAR TEST USER
  // ----------------------------------------------------------------
  const userPassword = await Bun.password.hash("User@123456");

  await prisma.user.upsert({
    where: { email: "user@app.com" },
    update: {},
    create: {
      email: "user@app.com",
      hashed_password: userPassword,
      role: Role.USER,
      account_status: "ACTIVE",
      profile: {
        create: {
          name: "Jane Doe",
          gender: "FEMALE",
          date_of_birth: new Date("1995-06-15"),
          height: 165,
          weight: 62,
          activity_level: ActivityLevel.LIGHTLY_ACTIVE,
          progress_pace: ProgressPace.BALANCED,
          cooking_skill: CookingSkill.BEGINNER,
          time_zone: "America/New_York",
        },
      },
      settings: {
        create: {
          meal_reminders_enabled: true,
        },
      },
      goals: {
        create: {
          daily_protein_target: 120,
          daily_carb_target: 180,
          daily_fat_target: 55,
          daily_calorie_target: 1675,
          goal_type: GoalType.LOSE_WEIGHT,
          target_weight: 57,
          dietary_type: DietaryType.BALANCED,
        },
      },
    },
  });
  console.log(`✅ Test user: user@app.com`);

  // ----------------------------------------------------------------
  // 3. INGREDIENT TYPES
  // ----------------------------------------------------------------
  const ingredientTypes = await Promise.all([
    prisma.ingredientType.upsert({
      where: { name: "Protein" },
      update: {},
      create: {
        name: "Protein",
        description: "Meat, fish, eggs, legumes, and other protein sources",
      },
    }),
    prisma.ingredientType.upsert({
      where: { name: "Vegetable" },
      update: {},
      create: { name: "Vegetable", description: "Fresh and cooked vegetables" },
    }),
    prisma.ingredientType.upsert({
      where: { name: "Fruit" },
      update: {},
      create: { name: "Fruit", description: "Fresh and dried fruits" },
    }),
    prisma.ingredientType.upsert({
      where: { name: "Grain" },
      update: {},
      create: {
        name: "Grain",
        description: "Rice, oats, pasta, bread, and other grains",
      },
    }),
    prisma.ingredientType.upsert({
      where: { name: "Dairy" },
      update: {},
      create: {
        name: "Dairy",
        description: "Milk, cheese, yogurt, and dairy products",
      },
    }),
    prisma.ingredientType.upsert({
      where: { name: "Fat & Oil" },
      update: {},
      create: {
        name: "Fat & Oil",
        description: "Cooking oils, butter, nuts, and seeds",
      },
    }),
    prisma.ingredientType.upsert({
      where: { name: "Spice & Herb" },
      update: {},
      create: {
        name: "Spice & Herb",
        description: "Dried spices, fresh herbs, and seasonings",
      },
    }),
    prisma.ingredientType.upsert({
      where: { name: "Condiment" },
      update: {},
      create: {
        name: "Condiment",
        description: "Sauces, dressings, and condiments",
      },
    }),
    prisma.ingredientType.upsert({
      where: { name: "Beverage" },
      update: {},
      create: {
        name: "Beverage",
        description:
          "Soft drinks, water, energy drinks, coffee, tea, and other drinks",
      },
    }),
  ]);

  const typeMap = Object.fromEntries(ingredientTypes.map((t) => [t.name, t.id]));
  console.log(`✅ ${ingredientTypes.length} ingredient types`);

  // ----------------------------------------------------------------
  // 4. ALLERGIES
  // ----------------------------------------------------------------
  const allergies = await Promise.all([
    prisma.allergy.upsert({
      where: { name: "Gluten" },
      update: {},
      create: {
        name: "Gluten",
        description: "Wheat, barley, rye, and related grains",
      },
    }),
    prisma.allergy.upsert({
      where: { name: "Dairy" },
      update: {},
      create: { name: "Dairy", description: "Milk and dairy products" },
    }),
    prisma.allergy.upsert({
      where: { name: "Eggs" },
      update: {},
      create: {
        name: "Eggs",
        description: "Hen eggs and egg-derived products",
      },
    }),
    prisma.allergy.upsert({
      where: { name: "Nuts" },
      update: {},
      create: {
        name: "Nuts",
        description: "Tree nuts including almonds, walnuts, cashews",
      },
    }),
    prisma.allergy.upsert({
      where: { name: "Peanuts" },
      update: {},
      create: { name: "Peanuts", description: "Peanuts and peanut products" },
    }),
    prisma.allergy.upsert({
      where: { name: "Shellfish" },
      update: {},
      create: {
        name: "Shellfish",
        description: "Shrimp, crab, lobster, and mollusks",
      },
    }),
    prisma.allergy.upsert({
      where: { name: "Fish" },
      update: {},
      create: {
        name: "Fish",
        description: "Finned fish such as salmon, tuna, cod",
      },
    }),
    prisma.allergy.upsert({
      where: { name: "Soy" },
      update: {},
      create: { name: "Soy", description: "Soybeans and soy-derived products" },
    }),
  ]);
  console.log(`✅ ${allergies.length} allergies`);

  // ----------------------------------------------------------------
  // 5. TAGS
  // ----------------------------------------------------------------
  const tags = await Promise.all([
    prisma.tag.upsert({
      where: { name: "High Protein" },
      update: {},
      create: {
        name: "High Protein",
        description: "Meals with 30g+ protein per serving",
      },
    }),
    prisma.tag.upsert({
      where: { name: "Low Carb" },
      update: {},
      create: {
        name: "Low Carb",
        description: "Meals with under 20g net carbs",
      },
    }),
    prisma.tag.upsert({
      where: { name: "Quick" },
      update: {},
      create: { name: "Quick", description: "Ready in 20 minutes or less" },
    }),
    prisma.tag.upsert({
      where: { name: "Meal Prep" },
      update: {},
      create: {
        name: "Meal Prep",
        description: "Suitable for batch cooking and storing",
      },
    }),
    prisma.tag.upsert({
      where: { name: "Gluten Free" },
      update: {},
      create: {
        name: "Gluten Free",
        description: "No gluten-containing ingredients",
      },
    }),
    prisma.tag.upsert({
      where: { name: "Dairy Free" },
      update: {},
      create: { name: "Dairy Free", description: "No dairy ingredients" },
    }),
    prisma.tag.upsert({
      where: { name: "Vegetarian" },
      update: {},
      create: { name: "Vegetarian", description: "No meat or fish" },
    }),
    prisma.tag.upsert({
      where: { name: "Keto" },
      update: {},
      create: { name: "Keto", description: "Very low carb, high fat" },
    }),
  ]);
  console.log(`✅ ${tags.length} tags`);

  // ----------------------------------------------------------------
  // 6. INGREDIENTS (from JSON files)
  // ----------------------------------------------------------------
  const ingredientsRaw: IngredientEntry[] = JSON.parse(
    fs.readFileSync(path.resolve("data", "ingredients_clean.json"), "utf-8"),
  );
  const productsRaw: ProductEntry[] = JSON.parse(
    fs.readFileSync(path.resolve("data", "egyptian_products.json"), "utf-8"),
  );

  await insertInBatches("ingredients_clean.json", ingredientsRaw, (item) => ({
    name: item.name,
    emoji: item.emoji ?? null,
    ingredient_type_id: typeMap[item.ingredient_type] ?? typeMap["Grain"],
    calories_per_100g: item.calories_per_100g,
    protein_per_100g: item.protein_per_100g,
    fat_per_100g: item.fat_per_100g,
    carbs_per_100g: item.carbs_per_100g,
    fiber_per_100g: item.fiber_per_100g,
    created_by: admin.id,
  }));

  await insertInBatches("egyptian_products.json", productsRaw, (item) => ({
    name: item.name,
    barcode: item.barcode,
    brand: item.brand,
    ingredient_type_id: typeMap[item.ingredient_type] ?? typeMap["Grain"],
    calories_per_100g: item.calories_per_100g,
    protein_per_100g: item.protein_per_100g,
    fat_per_100g: item.fat_per_100g,
    carbs_per_100g: item.carbs_per_100g,
    fiber_per_100g: item.fiber_per_100g,
    created_by: admin.id,
  }));

  // ----------------------------------------------------------------
  // 6a. DATA CORRECTIONS - fixes for ingredient_type bugs inherited from
  // the raw USDA source (eggs and butter were grouped under "Dairy and Egg
  // Products" / matched a naive "butter" keyword, so real eggs and both
  // dairy and plant-based butters ended up mistyped as Dairy).
  // insertInBatches above uses createMany/skipDuplicates, which only
  // inserts NEW rows by name - it never updates already-seeded rows, so
  // this explicit correction is needed for databases seeded before this fix.
  // ----------------------------------------------------------------
  const EGG_DAIRY_FIX_NAMES = [
    "Liquid or Frozen Egg Substitute, Fat Free", "Powder Egg Substitute",
    "Duck Egg, Raw", "Goose Egg, Raw", "Quail Egg, Raw", "Turkey Egg, Raw",
    "White Egg, Dried", "White Egg", "Fried Egg", "Hard-boiled Egg",
    "Omelet Egg", "Poached Egg", "Scrambled Egg", "Dried Egg", "Egg",
    "Yolk Egg, Dried", "Yolk Egg", "Frozen Mixture Eggs, Scrambled",
  ];
  const BUTTER_DAIRY_FIX_NAMES = [
    "Clarified Butter (ghee)", "Salted Butter", "Whipped Butter", "Unsalted Butter",
    "Unsalted Butter Stick", "Clarified Butter Ghee", "Peanut Butter", "Almond Butter",
    "Unsalted Light Butter Stick", "English Muffin with Butter",
    // egyptian_products.json branded peanut/almond butters, same bug
    "peanut butter creamy", "Peanut butter", "Peanut butter (a.m.r)", "Almond butter",
  ];

  const { count: eggsFixed } = await prisma.ingredient.updateMany({
    where: { name: { in: EGG_DAIRY_FIX_NAMES }, ingredient_type_id: typeMap["Dairy"] },
    data: { ingredient_type_id: typeMap["Protein"] },
  });
  const { count: buttersFixed } = await prisma.ingredient.updateMany({
    where: { name: { in: BUTTER_DAIRY_FIX_NAMES }, ingredient_type_id: typeMap["Dairy"] },
    data: { ingredient_type_id: typeMap["Fat & Oil"] },
  });
  // One-off: "Strawberry" (Basma brand) was mistyped as Grain - macros match
  // real strawberries, so this is a fruit product, not a data-entry typo
  // shared with any other row (unlike the egg/butter bugs above).
  await prisma.ingredient.updateMany({
    where: { name: "Strawberry", ingredient_type_id: typeMap["Grain"] },
    data: { ingredient_type_id: typeMap["Fruit"] },
  });

  // Rename bare "Egg" -> "Egg, Whole, Raw" for already-seeded rows. The old
  // "Egg" row may have real references (meals/logs), so keep it and instead
  // remove the freshly-inserted "Egg, Whole, Raw" duplicate (from the
  // updated ingredients_clean.json, still reference-free at this point)
  // before renaming the old row in place.
  const bareEgg = await prisma.ingredient.findUnique({ where: { name: "Egg" } });
  let eggRenamed = false;
  if (bareEgg) {
    const newEgg = await prisma.ingredient.findUnique({ where: { name: "Egg, Whole, Raw" } });
    if (newEgg) {
      await prisma.ingredient.delete({ where: { id: newEgg.id } });
    }
    await prisma.ingredient.update({ where: { id: bareEgg.id }, data: { name: "Egg, Whole, Raw" } });
    eggRenamed = true;
  }
  console.log(`✅ Corrected ${eggsFixed} egg + ${buttersFixed} butter categories${eggRenamed ? ", resolved 'Egg' -> 'Egg, Whole, Raw'" : ""}`);

  // ----------------------------------------------------------------
  // 7. EGYPTIAN DISHES
  // ----------------------------------------------------------------
  const egyptianDishesRaw: EgyptianDishEntry[] = JSON.parse(
    fs.readFileSync(path.resolve("data", "egyptian_dishes.json"), "utf-8"),
  );
  await insertInBatches("egyptian_dishes.json", egyptianDishesRaw, (item) => ({
    name: item.name,
    emoji: item.emoji ?? null,
    ingredient_type_id: typeMap[item.ingredient_type] ?? typeMap["Grain"],
    calories_per_100g: item.calories_per_100g,
    protein_per_100g: item.protein_per_100g,
    fat_per_100g: item.fat_per_100g,
    carbs_per_100g: item.carbs_per_100g,
    fiber_per_100g: item.fiber_per_100g,
    created_by: admin.id,
  }));

  // ----------------------------------------------------------------
  // 7a. Clear existing portions - always regenerated from source data.
  // Confirmed no DailyLogIngredient/MealIngredient FK references
  // IngredientPortion (they store unit/quantity as plain snapshotted
  // values), so this is safe to wipe and rebuild on every seed run.
  // ----------------------------------------------------------------
  const { count: clearedPortions } = await prisma.ingredientPortion.deleteMany({});
  console.log(`🧹 Cleared ${clearedPortions} existing portions`);

  // ----------------------------------------------------------------
  // 7b. FNDDS SURVEY FOODS + PORTIONS (from cleaned file)
  // ----------------------------------------------------------------
  const fnddsPath = path.resolve("data", "CleanSurveyDownload.json");
  let fnddsEntries: FNDDSEntry[] = [];
  if (fs.existsSync(fnddsPath)) {
    fnddsEntries = JSON.parse(fs.readFileSync(fnddsPath, "utf-8"));

    await insertInBatches("CleanSurveyDownload.json", fnddsEntries, (item) => ({
      name: item.name,
      emoji: null,
      ingredient_type_id: typeMap[item.ingredient_type] ?? typeMap["Grain"],
      calories_per_100g: item.calories_per_100g,
      protein_per_100g: item.protein_per_100g,
      fat_per_100g: item.fat_per_100g,
      carbs_per_100g: item.carbs_per_100g,
      fiber_per_100g: item.fiber_per_100g,
      created_by: admin.id,
    }));
  }

  // Seed portions from any source that carries a `portions` array
  // (FNDDS entries, and any hand-curated ingredients_clean/egyptian_*
  // entries that specify their own custom portions).
  console.log("🌱 Seeding ingredient portions...");
  const allIngs = await prisma.ingredient.findMany({ select: { id: true, name: true } });
  const nameToIngId = new Map(allIngs.map((i) => [i.name, i.id]));

  const portionData: { ingredient_id: string; unit: string; label: string | null; gram_weight: number }[] = [];
  for (const item of [...ingredientsRaw, ...productsRaw, ...egyptianDishesRaw, ...fnddsEntries]) {
    if (!item.portions?.length) continue;
    const ingredient_id = nameToIngId.get(item.name);
    if (!ingredient_id) continue;
    for (const p of item.portions) {
      portionData.push({ ingredient_id, unit: p.unit, label: p.label ?? null, gram_weight: p.gram_weight });
    }
  }

  let portionsInserted = 0;
  for (let i = 0; i < portionData.length; i += BATCH) {
    const chunk = portionData.slice(i, i + BATCH);
    const result = await prisma.ingredientPortion.createMany({ data: chunk, skipDuplicates: true });
    portionsInserted += result.count;
    process.stdout.write(`  portions: ${i + chunk.length}/${portionData.length}\r`);
  }
  console.log(`✅ ${portionsInserted} portions inserted         `);

  // ----------------------------------------------------------------
  // 7c. TYPE-BASED DEFAULT PORTIONS for ingredients without any portions
  // ----------------------------------------------------------------
  const TYPE_DEFAULT_PORTIONS: Record<string, { unit: string; label: string; gram_weight: number }[]> = {
    "Dairy":        [{ unit: "tsp",   label: "Teaspoon",    gram_weight: 5    },
                     { unit: "tbsp",  label: "Tablespoon",  gram_weight: 15   },
                     { unit: "cup",   label: "Cup",         gram_weight: 240  }],
    "Fat & Oil":    [{ unit: "tsp",   label: "Teaspoon",    gram_weight: 4.5  },
                     { unit: "tbsp",  label: "Tablespoon",  gram_weight: 13.5 }],
    "Spice & Herb": [{ unit: "tsp",   label: "Teaspoon",    gram_weight: 2.5  },
                     { unit: "tbsp",  label: "Tablespoon",  gram_weight: 7    }],
    "Condiment":    [{ unit: "tbsp",  label: "Tablespoon",  gram_weight: 15   }],
    "Beverage":     [{ unit: "cup",   label: "Cup",         gram_weight: 240  },
                     { unit: "fl_oz", label: "Fluid Ounce", gram_weight: 29.5 }],
    "Grain":        [{ unit: "cup",   label: "Cup",         gram_weight: 130  },
                     { unit: "pcs",   label: "Slice",       gram_weight: 30   }],
    "Fruit":        [{ unit: "pcs",   label: "Piece",       gram_weight: 150  },
                     { unit: "cup",   label: "Cup",         gram_weight: 150  }],
    "Vegetable":    [{ unit: "cup",   label: "Cup",         gram_weight: 100  }],
    // Was entirely missing - the largest ingredient category (meat/fish/eggs/
    // legumes, ~1,925 items) had zero portions from any source. Deliberately
    // rough: a generic "piece" of protein varies wildly by ingredient (fillet
    // vs egg vs cutlet) - this exists only so resolveGrams never throws for a
    // Protein item with no real per-ingredient data, not an accuracy guarantee.
    // Prefer real per-ingredient portions over relying on this fallback.
    "Protein":      [{ unit: "pcs",   label: "Piece",       gram_weight: 100  },
                     { unit: "cup",   label: "Cup",         gram_weight: 140  }],
  };

  console.log("🌱 Seeding type-based default portions...");
  const uncoveredIngs = (await prisma.ingredient.findMany({
    where: { portions: { none: {} } },
    select: { id: true, type: { select: { name: true } } },
  })) as { id: string; type: { name: string } }[];

  const defaultPortionData = uncoveredIngs.flatMap((ing) => {
    const defaults = TYPE_DEFAULT_PORTIONS[ing.type.name] ?? [];
    return defaults.map((p) => ({ ingredient_id: ing.id, unit: p.unit, label: p.label, gram_weight: p.gram_weight }));
  });

  let defaultPortionsInserted = 0;
  for (let i = 0; i < defaultPortionData.length; i += BATCH) {
    const chunk = defaultPortionData.slice(i, i + BATCH);
    const result = await prisma.ingredientPortion.createMany({ data: chunk, skipDuplicates: true });
    defaultPortionsInserted += result.count;
  }
  console.log(`✅ ${defaultPortionsInserted} default portions seeded for ${uncoveredIngs.length} uncovered ingredients`);

  // ----------------------------------------------------------------
  // 8. MEAL RECIPES (from JSON file)
  // ----------------------------------------------------------------
  const mealRecipesRaw: MealRecipeEntry[] = JSON.parse(
    fs.readFileSync(path.resolve("data", "meal_recipes.json"), "utf-8"),
  );

  const allIngredients = await prisma.ingredient.findMany({
    select: {
      id: true,
      name: true,
      protein_per_100g: true,
      fat_per_100g: true,
      carbs_per_100g: true,
      calories_per_100g: true,
    },
  });
  const ingredientNameMap = new Map(
    allIngredients.map((i) => [i.name.toLowerCase(), i]),
  );

  const ingredientAliases = new Map<string, string>([
    ["egg", "Egg, Whole, Raw"],
    ["eggs", "Egg, Whole, Raw"],
    ["boiled eggs", "Egg, Whole, Raw"],
    ["tomato", "Red Tomatoes, Ripe, Year Round Average, Raw"],
    ["tomatoes", "Red Tomatoes, Ripe, Year Round Average, Raw"],
    ["onion", "Raw Onions"],
    ["onions", "Raw Onions"],
    ["garlic", "Garlic"],
    ["bell pepper", "Bell Peppers"],
    ["bell peppers", "Bell Peppers"],
    ["green pepper", "Green Bell Pepper"],
    ["green peppers", "Green Bell Pepper"],
    ["olive oil", "Olive Oil"],
    ["cumin", "Cumin"],
    ["pita bread", "Pita Bread"],
    ["baladi bread", "Baladi Bread"],
    ["whole wheat baladi bread", "Baladi Bread"],
    ["whole wheat tortilla", "Ready-to-bake or -fry Tortillas, Whole Wheat"],
    ["whole wheat wrap", "Ready-to-bake or -fry Tortillas, Whole Wheat"],
    ["greek yogurt", "Greek Yogurt"],
    ["yogurt", "Greek Yogurt"],
  ]);

  const ingredientTokens = new Map<string, string[]>();

  const normalizeIngredientTokens = (value: string): string[] => {
    const stopWords = new Set([
      "raw",
      "cooked",
      "chopped",
      "minced",
      "diced",
      "sliced",
      "roasted",
      "toasted",
      "boiled",
      "grilled",
      "fresh",
      "frozen",
      "finely",
      "mashed",
      "cubed",
      "halved",
      "whole",
      "wheat",
      "before",
      "cooking",
      "optional",
      "unsweetened",
      "prepared",
      "drained",
      "added",
      "with",
      "and",
      "or",
      "the",
      "a",
      "an",
      "of",
      "in",
      "to",
      "from",
      "lowfat",
      "low",
      "fat",
      "year",
      "round",
      "average",
      "recipe",
      "style",
    ]);

    return value
      .toLowerCase()
      .replace(/\([^)]*\)/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .split(/\s+/)
      .filter(Boolean)
      .map((token) => {
        if (token.endsWith("ies") && token.length > 3) return token.slice(0, -3) + "y";
        if (token.endsWith("oes") && token.length > 3) return token.slice(0, -2);
        if (token.endsWith("s") && token.length > 3 && !token.endsWith("ss")) return token.slice(0, -1);
        return token;
      })
      .filter((token) => !stopWords.has(token));
  };

  const ingredientCandidates = allIngredients.map((ingredient) => {
    const tokens = normalizeIngredientTokens(ingredient.name);
    ingredientTokens.set(ingredient.id, tokens);
    return {
      ingredient,
      tokenSet: new Set(tokens),
      tokenCount: tokens.length,
    };
  });

  const registerIngredient = (ingredient: (typeof allIngredients)[number]) => {
    ingredientNameMap.set(ingredient.name.toLowerCase(), ingredient);
    const tokens = normalizeIngredientTokens(ingredient.name);
    ingredientTokens.set(ingredient.id, tokens);
    ingredientCandidates.push({
      ingredient,
      tokenSet: new Set(tokens),
      tokenCount: tokens.length,
    });
  };

  let placeholderIngredientsCreated = 0;

  const guessIngredientTypeName = (ingredientName: string): string => {
    const lower = ingredientName.toLowerCase();
    placeholderIngredientsCreated++;
    if (/(oil|butter|ghee|tahini|mayo|mayonnaise|almond butter|peanut butter|coconut oil)/.test(lower)) {
      return "Fat & Oil";
    }

    if (/(coffee|tea|water|juice|milk|yogurt|labneh|buttermilk|coconut water|lemonade|refresher|sorbet|drink|smoothie|cider|shake)/.test(lower)) {
      return "Beverage";
    }

    if (/(bread|pita|wrap|tortilla|rice|pasta|oats|granola|muesli|quinoa|flour|cracker|macaroni|noodle|bagel|couscous)/.test(lower)) {
      return "Grain";
    }

    if (/(egg|chicken|beef|lamb|meat|fish|shrimp|tuna|salmon|chickpea|lentil|falafel|bean|tofu|protein)/.test(lower)) {
      return "Protein";
    }

    if (/(cumin|paprika|zaa'?tar|coriander|cinnamon|spice|seasoning|thyme|sumac|pepper|garlic|onion|mint|parsley|basil|oregano|curry|saffron|ginger|turmeric|herb)/.test(lower)) {
      return "Spice & Herb";
    }

    if (/(apple|banana|berries|mango|pineapple|avocado|grape|lemon|lime|orange|strawberry|tomato|cucumber|eggplant|okra|carrot|potato|sweet potato|spinach|lettuce|zucchini|pepper|molokhia)/.test(lower)) {
      return "Vegetable";
    }

    return "Vegetable";
  };

  const createMissingIngredient = async (ingredientName: string) => {
    const ingredientTypeName = guessIngredientTypeName(ingredientName);
    const ingredientTypeId = typeMap[ingredientTypeName] ?? typeMap["Vegetable"];
    if (!ingredientTypeId) {
      throw new Error(`Missing ingredient type id for placeholder ingredient: ${ingredientName}`);
    }
    const created = await prisma.ingredient.upsert({
      where: { name: ingredientName },
      update: {},
      create: {
        name: ingredientName,
        emoji: null,
        barcode: null,
        brand: null,
        ingredient_type_id: ingredientTypeId,
        calories_per_100g: 0,
        protein_per_100g: 0,
        fat_per_100g: 0,
        carbs_per_100g: 0,
        fiber_per_100g: 0,
        created_by: admin.id,
      },
    });

    registerIngredient(created);
    console.warn(`⚠️  Seeded missing ingredient placeholder: ${ingredientName}`);
    return created;
  };

  const resolveIngredient = async (ingredientName: string) => {
    const exact = ingredientNameMap.get(ingredientName.toLowerCase());
    if (exact) return exact;

    const aliasName = ingredientAliases.get(ingredientName.toLowerCase());
    if (aliasName) {
      const aliased = ingredientNameMap.get(aliasName.toLowerCase());
      if (aliased) return aliased;
    }

    const recipeTokens = normalizeIngredientTokens(ingredientName);
    if (recipeTokens.length) {
      let bestMatch: (typeof allIngredients)[number] | undefined;
      let bestScore = -Infinity;

      for (const candidate of ingredientCandidates) {
        let matchesAll = true;
        for (const token of recipeTokens) {
          if (!candidate.tokenSet.has(token)) {
            matchesAll = false;
            break;
          }
        }

        if (!matchesAll) continue;

        const score = recipeTokens.length * 100 - candidate.tokenCount;
        if (score > bestScore) {
          bestScore = score;
          bestMatch = candidate.ingredient;
        }
      }

      if (bestMatch) return bestMatch;
    }

    return createMissingIngredient(ingredientName);
  };

  const unitToGrams = (quantity: number, unit: string): number => {
    switch (unit) {
      case "tsp": return quantity * 5;
      case "tbsp": return quantity * 15;
      default: return quantity; // g and ml treated as 1:1
    }
  };

  let mealsInserted = 0;
  let mealsUpdated = 0;
  let mealsProcessed = 0;

  for (const recipe of mealRecipesRaw) {
    const existing = await prisma.meal.findFirst({ where: { name: recipe.name } });

    const resolvedIngredients: {
      ingredient_id: string;
      quantity: number;
      unit: string;
      calories_contribution: number;
      protein_contribution: number;
      carb_contribution: number;
      fat_contribution: number;
    }[] = [];
    const seen = new Set<string>();

    for (const ing of recipe.ingredients) {
      const found = await resolveIngredient(ing.name);
      if (seen.has(found.id)) continue;
      seen.add(found.id);
      const grams = unitToGrams(ing.quantity, ing.unit);
      resolvedIngredients.push({
        ingredient_id: found.id,
        quantity: ing.quantity,
        unit: ing.unit,
        calories_contribution: (found.calories_per_100g / 100) * grams,
        protein_contribution: (found.protein_per_100g / 100) * grams,
        carb_contribution: (found.carbs_per_100g / 100) * grams,
        fat_contribution: (found.fat_per_100g / 100) * grams,
      });
    }

    const mealBaseData = {
      name: recipe.name,
      type: recipe.type as MealType,
      serving_size: recipe.serving_size,
      serving_unit: recipe.serving_unit,
      protein_grams: recipe.protein_grams,
      carb_grams: recipe.carb_grams,
      fat_grams: recipe.fat_grams,
      estimated_time_to_prepare_min: recipe.estimated_time_to_prepare_min,
      recipe_instructions: recipe.recipe_instructions,
    };

    if (existing) {
      await prisma.meal.update({
        where: { id: existing.id },
        data: {
          ...mealBaseData,
          ingredients: {
            deleteMany: {},
            create: resolvedIngredients,
          },
        },
      });
      mealsUpdated++;
    } else {
      await prisma.meal.create({
        data: {
          ...mealBaseData,
          created_by: admin.id,
          ingredients: {
            create: resolvedIngredients,
          },
          visibility: { create: { is_public: true, is_approved: true } },
        },
      });
      mealsInserted++;
    }
    mealsProcessed++;
    process.stdout.write(`  Meals: ${mealsProcessed}/${mealRecipesRaw.length}\r`);
  }
  console.log(`✅ ${mealsInserted} meals inserted, ${mealsUpdated} meals updated (${placeholderIngredientsCreated} ingredient placeholders created)         `);

  // ----------------------------------------------------------------
  // 9. ML DETECTION KEY → CATALOG MAPPING
  // Curated mapping from the ML service's fixed detection vocabulary
  // (Machine-Learning-Model/App/model.py PORTION_CONFIG keys) to an
  // existing Ingredient or Meal, resolved by exact name. Must run after
  // ingredients and meals are seeded above.
  // ----------------------------------------------------------------
  const mlMappingsRaw: {
    ml_key: string;
    ingredient_name?: string;
    meal_name?: string;
    notes?: string;
  }[] = JSON.parse(
    fs.readFileSync(path.resolve("data", "ml_food_key_mappings.json"), "utf-8"),
  );

  let mappingsUpserted = 0;
  for (const entry of mlMappingsRaw) {
    let ingredient_id: string | null = null;
    let meal_id: string | null = null;

    if (entry.meal_name) {
      const meal = await prisma.meal.findFirst({ where: { name: entry.meal_name } });
      if (meal) meal_id = meal.id;
      else console.warn(`⚠️  ml_key "${entry.ml_key}": meal "${entry.meal_name}" not found, skipping`);
    }
    if (entry.ingredient_name) {
      const ingredient = await prisma.ingredient.findUnique({ where: { name: entry.ingredient_name } });
      if (ingredient) ingredient_id = ingredient.id;
      else console.warn(`⚠️  ml_key "${entry.ml_key}": ingredient "${entry.ingredient_name}" not found, skipping`);
    }
    if (!ingredient_id && !meal_id) continue;

    await prisma.foodDetectionKeyMapping.upsert({
      where: { ml_key: entry.ml_key },
      update: { ingredient_id, meal_id, notes: entry.notes ?? null },
      create: { ml_key: entry.ml_key, ingredient_id, meal_id, notes: entry.notes ?? null },
    });
    mappingsUpserted++;
  }
  console.log(`✅ ${mappingsUpserted}/${mlMappingsRaw.length} ML food key mappings resolved`);

  console.log("\n🎉 Seeding complete!");
  console.log("---------------------------------");
  console.log("user   → email         / password");
  console.log("Admin  → admin@app.com / Admin@123456");
  console.log("User   → user@app.com  / User@123456");
  console.log("---------------------------------");
}

main()
  .catch(async (e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
