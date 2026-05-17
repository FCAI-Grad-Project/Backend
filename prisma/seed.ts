import "dotenv/config";
import {
  PrismaClient,
  MealType,
  ActivityLevel,
  ProgressPace,
  CookingSkill,
  GoalType,
  DietaryType,
  Role,
} from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const pool = new PrismaPg({ connectionString: `${process.env.POSTGRES_URL}` });
const prisma = new PrismaClient({ adapter: pool });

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
        create: {
          breakfast_reminder: false,
          lunch_reminder: false,
          dinner_reminder: false,
        },
      },
      goals: {
        create: {
          daily_protein_target: 150,
          daily_carb_target: 250,
          daily_fat_target: 65,
          daily_calorie_target: 2185,
          goal_type: GoalType.MAINTAIN,
          dietary_type: DietaryType.BALANCED  ,
        },
      },
    },
  });
  console.log(`✅ Admin user: ${admin.email}`);

  // ----------------------------------------------------------------
  // 2. REGULAR TEST USER
  // ----------------------------------------------------------------
  const userPassword = await Bun.password.hash("User@123456");

  const testUser = await prisma.user.upsert({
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
          breakfast_reminder: true,
          lunch_reminder: true,
          dinner_reminder: false,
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
  console.log(`✅ Test user: ${testUser.email}`);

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
        description: "Soft drinks, water, energy drinks, coffee, tea, and other drinks",
      },
    }),
  ]);

  const [protein, vegetable, fruit, grain, dairy, fatOil, spice] =
    ingredientTypes;
  console.log(`✅ ${ingredientTypes.length} ingredient types`);

  // ----------------------------------------------------------------
  // 4. INGREDIENTS
  // ----------------------------------------------------------------
  const ingredients = await Promise.all([
    // Proteins
    prisma.ingredient.upsert({
      where: { name: "Chicken Breast" },
      update: {},
      create: {
        name: "Chicken Breast",
        protein_per_100g: 31,
        fat_per_100g: 3.6,
        carbs_per_100g: 0,
        calories_per_100g: 165,
        base_unit_weight: 150,
        ingredient_type_id: protein.id,
        created_by: admin.id,
      },
    }),
    prisma.ingredient.upsert({
      where: { name: "Salmon Fillet" },
      update: {},
      create: {
        name: "Salmon Fillet",
        protein_per_100g: 25,
        fat_per_100g: 13,
        carbs_per_100g: 0,
        calories_per_100g: 208,
        base_unit_weight: 150,
        ingredient_type_id: protein.id,
        created_by: admin.id,
      },
    }),
    prisma.ingredient.upsert({
      where: { name: "Eggs" },
      update: {},
      create: {
        name: "Eggs",
        protein_per_100g: 13,
        fat_per_100g: 11,
        carbs_per_100g: 1.1,
        calories_per_100g: 155,
        base_unit_weight: 50,
        ingredient_type_id: protein.id,
        created_by: admin.id,
      },
    }),
    prisma.ingredient.upsert({
      where: { name: "Tuna (canned)" },
      update: {},
      create: {
        name: "Tuna (canned)",
        protein_per_100g: 26,
        fat_per_100g: 1,
        carbs_per_100g: 0,
        calories_per_100g: 116,
        base_unit_weight: 100,
        ingredient_type_id: protein.id,
        created_by: admin.id,
      },
    }),
    prisma.ingredient.upsert({
      where: { name: "Ground Beef (lean)" },
      update: {},
      create: {
        name: "Ground Beef (lean)",
        protein_per_100g: 26,
        fat_per_100g: 10,
        carbs_per_100g: 0,
        calories_per_100g: 215,
        base_unit_weight: 100,
        ingredient_type_id: protein.id,
        created_by: admin.id,
      },
    }),

    // Vegetables
    prisma.ingredient.upsert({
      where: { name: "Broccoli" },
      update: {},
      create: {
        name: "Broccoli",
        protein_per_100g: 2.8,
        fat_per_100g: 0.4,
        carbs_per_100g: 7,
        calories_per_100g: 34,
        base_unit_weight: 90,
        ingredient_type_id: vegetable.id,
        created_by: admin.id,
      },
    }),
    prisma.ingredient.upsert({
      where: { name: "Spinach" },
      update: {},
      create: {
        name: "Spinach",
        protein_per_100g: 2.9,
        fat_per_100g: 0.4,
        carbs_per_100g: 3.6,
        calories_per_100g: 23,
        base_unit_weight: 30,
        ingredient_type_id: vegetable.id,
        created_by: admin.id,
      },
    }),
    prisma.ingredient.upsert({
      where: { name: "Cherry Tomatoes" },
      update: {},
      create: {
        name: "Cherry Tomatoes",
        protein_per_100g: 0.9,
        fat_per_100g: 0.2,
        carbs_per_100g: 3.9,
        calories_per_100g: 18,
        base_unit_weight: 17,
        ingredient_type_id: vegetable.id,
        created_by: admin.id,
      },
    }),
    prisma.ingredient.upsert({
      where: { name: "Avocado" },
      update: {},
      create: {
        name: "Avocado",
        protein_per_100g: 2,
        fat_per_100g: 15,
        carbs_per_100g: 9,
        calories_per_100g: 160,
        base_unit_weight: 150,
        ingredient_type_id: vegetable.id,
        created_by: admin.id,
      },
    }),
    prisma.ingredient.upsert({
      where: { name: "Sweet Potato" },
      update: {},
      create: {
        name: "Sweet Potato",
        protein_per_100g: 1.6,
        fat_per_100g: 0.1,
        carbs_per_100g: 20,
        calories_per_100g: 86,
        base_unit_weight: 130,
        ingredient_type_id: vegetable.id,
        created_by: admin.id,
      },
    }),

    // Fruits
    prisma.ingredient.upsert({
      where: { name: "Banana" },
      update: {},
      create: {
        name: "Banana",
        protein_per_100g: 1.1,
        fat_per_100g: 0.3,
        carbs_per_100g: 23,
        calories_per_100g: 89,
        base_unit_weight: 118,
        ingredient_type_id: fruit.id,
        created_by: admin.id,
      },
    }),
    prisma.ingredient.upsert({
      where: { name: "Blueberries" },
      update: {},
      create: {
        name: "Blueberries",
        protein_per_100g: 0.7,
        fat_per_100g: 0.3,
        carbs_per_100g: 14,
        calories_per_100g: 57,
        base_unit_weight: 5,
        ingredient_type_id: fruit.id,
        created_by: admin.id,
      },
    }),

    // Grains
    prisma.ingredient.upsert({
      where: { name: "Brown Rice (cooked)" },
      update: {},
      create: {
        name: "Brown Rice (cooked)",
        protein_per_100g: 2.6,
        fat_per_100g: 0.9,
        carbs_per_100g: 23,
        calories_per_100g: 111,
        base_unit_weight: 195,
        ingredient_type_id: grain.id,
        created_by: admin.id,
      },
    }),
    prisma.ingredient.upsert({
      where: { name: "Rolled Oats" },
      update: {},
      create: {
        name: "Rolled Oats",
        protein_per_100g: 13,
        fat_per_100g: 7,
        carbs_per_100g: 68,
        calories_per_100g: 389,
        base_unit_weight: 40,
        ingredient_type_id: grain.id,
        created_by: admin.id,
      },
    }),
    prisma.ingredient.upsert({
      where: { name: "Whole Wheat Bread" },
      update: {},
      create: {
        name: "Whole Wheat Bread",
        protein_per_100g: 9,
        fat_per_100g: 3.5,
        carbs_per_100g: 43,
        calories_per_100g: 247,
        base_unit_weight: 30,
        ingredient_type_id: grain.id,
        created_by: admin.id,
      },
    }),
    prisma.ingredient.upsert({
      where: { name: "Quinoa (cooked)" },
      update: {},
      create: {
        name: "Quinoa (cooked)",
        protein_per_100g: 4.4,
        fat_per_100g: 1.9,
        carbs_per_100g: 22,
        calories_per_100g: 120,
        base_unit_weight: 185,
        ingredient_type_id: grain.id,
        created_by: admin.id,
      },
    }),

    // Dairy
    prisma.ingredient.upsert({
      where: { name: "Greek Yogurt (plain)" },
      update: {},
      create: {
        name: "Greek Yogurt (plain)",
        protein_per_100g: 10,
        fat_per_100g: 0.4,
        carbs_per_100g: 3.6,
        calories_per_100g: 59,
        base_unit_weight: 170,
        ingredient_type_id: dairy.id,
        created_by: admin.id,
      },
    }),
    prisma.ingredient.upsert({
      where: { name: "Cheddar Cheese" },
      update: {},
      create: {
        name: "Cheddar Cheese",
        protein_per_100g: 25,
        fat_per_100g: 33,
        carbs_per_100g: 1.3,
        calories_per_100g: 402,
        base_unit_weight: 28,
        ingredient_type_id: dairy.id,
        created_by: admin.id,
      },
    }),
    prisma.ingredient.upsert({
      where: { name: "Milk (whole)" },
      update: {},
      create: {
        name: "Milk (whole)",
        protein_per_100g: 3.2,
        fat_per_100g: 3.9,
        carbs_per_100g: 4.8,
        calories_per_100g: 61,
        base_unit_weight: 240,
        ingredient_type_id: dairy.id,
        created_by: admin.id,
      },
    }),

    // Fats & Oils
    prisma.ingredient.upsert({
      where: { name: "Olive Oil" },
      update: {},
      create: {
        name: "Olive Oil",
        protein_per_100g: 0,
        fat_per_100g: 100,
        carbs_per_100g: 0,
        calories_per_100g: 884,
        base_unit_weight: 14,
        ingredient_type_id: fatOil.id,
        created_by: admin.id,
      },
    }),
    prisma.ingredient.upsert({
      where: { name: "Almonds" },
      update: {},
      create: {
        name: "Almonds",
        protein_per_100g: 21,
        fat_per_100g: 50,
        carbs_per_100g: 22,
        calories_per_100g: 579,
        base_unit_weight: 24,
        ingredient_type_id: fatOil.id,
        created_by: admin.id,
      },
    }),

    // Spices
    prisma.ingredient.upsert({
      where: { name: "Garlic" },
      update: {},
      create: {
        name: "Garlic",
        protein_per_100g: 6.4,
        fat_per_100g: 0.5,
        carbs_per_100g: 33,
        calories_per_100g: 149,
        base_unit_weight: 3,
        ingredient_type_id: spice.id,
        created_by: admin.id,
      },
    }),
  ]);

  const ingredientMap = Object.fromEntries(ingredients.map((i) => [i.name, i]));
  console.log(`✅ ${ingredients.length} ingredients`);

  // ----------------------------------------------------------------
  // 5. ALLERGIES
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
  // 6. TAGS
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

  const tagMap = Object.fromEntries(tags.map((t) => [t.name, t]));
  console.log(`✅ ${tags.length} tags`);

  // ----------------------------------------------------------------
  // 7. MEALS  (admin is the creator)
  // ----------------------------------------------------------------

  // Helper: compute macro contributions from ingredients
  function calcContributions(
    ingredient: (typeof ingredients)[0],
    quantity: number,
    unit: string,
  ) {
    // Assume quantity is in grams for simplicity; adjust if unit differs
    const factor =
      unit === "g"
        ? quantity / 100
        : (quantity * ingredient.base_unit_weight) / 100;
    return {
      calories_contribution: parseFloat(
        (ingredient.calories_per_100g * factor).toFixed(2),
      ),
      protein_contribution: parseFloat(
        (ingredient.protein_per_100g * factor).toFixed(2),
      ),
      carb_contribution: parseFloat(
        (ingredient.carbs_per_100g * factor).toFixed(2),
      ),
      fat_contribution: parseFloat(
        (ingredient.fat_per_100g * factor).toFixed(2),
      ),
    };
  }

  // --- Meal 1: Grilled Chicken & Brown Rice ---
  const meal1 = await prisma.meal.create({
    data: {
      name: "Grilled Chicken & Brown Rice Bowl",
      description:
        "A simple, high-protein meal-prep staple with lean chicken and complex carbs.",
      type: MealType.LUNCH,
      protein_grams: 52,
      carb_grams: 46,
      fat_grams: 9,
      serving_size: 400,
      serving_unit: "g",
      estimated_time_to_prepare_min: 30,
      recipe_instructions: `1. Season chicken breast with garlic, salt, and pepper.\n2. Grill over medium-high heat for 6–7 minutes per side until cooked through.\n3. Rest for 5 minutes, then slice.\n4. Serve over cooked brown rice with steamed broccoli on the side.`,
      is_public: true,
      is_approved: true,
      created_by: admin.id,
      ingredients: {
        create: [
          {
            ingredient_id: ingredientMap["Chicken Breast"].id,
            quantity: 150,
            unit: "g",
            ...calcContributions(ingredientMap["Chicken Breast"], 150, "g"),
          },
          {
            ingredient_id: ingredientMap["Brown Rice (cooked)"].id,
            quantity: 195,
            unit: "g",
            ...calcContributions(
              ingredientMap["Brown Rice (cooked)"],
              195,
              "g",
            ),
          },
          {
            ingredient_id: ingredientMap["Broccoli"].id,
            quantity: 90,
            unit: "g",
            ...calcContributions(ingredientMap["Broccoli"], 90, "g"),
          },
          {
            ingredient_id: ingredientMap["Olive Oil"].id,
            quantity: 10,
            unit: "g",
            ...calcContributions(ingredientMap["Olive Oil"], 10, "g"),
          },
          {
            ingredient_id: ingredientMap["Garlic"].id,
            quantity: 5,
            unit: "g",
            ...calcContributions(ingredientMap["Garlic"], 5, "g"),
          },
        ],
      },
      tags: {
        create: [
          { tag_id: tagMap["High Protein"].id, is_auto_assigned: true },
          { tag_id: tagMap["Meal Prep"].id },
          { tag_id: tagMap["Gluten Free"].id, is_auto_assigned: true },
          { tag_id: tagMap["Dairy Free"].id, is_auto_assigned: true },
        ],
      },
    },
  });

  // --- Meal 2: Salmon with Spinach & Avocado ---
  const meal2 = await prisma.meal.create({
    data: {
      name: "Baked Salmon with Spinach & Avocado",
      description:
        "Omega-3-rich salmon over fresh spinach with creamy avocado.",
      type: MealType.DINNER,
      protein_grams: 42,
      carb_grams: 12,
      fat_grams: 35,
      serving_size: 350,
      serving_unit: "g",
      estimated_time_to_prepare_min: 25,
      recipe_instructions: `1. Preheat oven to 200°C (400°F).\n2. Place salmon on a lined baking sheet, drizzle with olive oil, season.\n3. Bake for 12–15 minutes until flaky.\n4. Serve over fresh spinach with sliced avocado and cherry tomatoes.`,
      is_public: true,
      is_approved: true,
      created_by: admin.id,
      ingredients: {
        create: [
          {
            ingredient_id: ingredientMap["Salmon Fillet"].id,
            quantity: 150,
            unit: "g",
            ...calcContributions(ingredientMap["Salmon Fillet"], 150, "g"),
          },
          {
            ingredient_id: ingredientMap["Spinach"].id,
            quantity: 60,
            unit: "g",
            ...calcContributions(ingredientMap["Spinach"], 60, "g"),
          },
          {
            ingredient_id: ingredientMap["Avocado"].id,
            quantity: 75,
            unit: "g",
            ...calcContributions(ingredientMap["Avocado"], 75, "g"),
          },
          {
            ingredient_id: ingredientMap["Cherry Tomatoes"].id,
            quantity: 50,
            unit: "g",
            ...calcContributions(ingredientMap["Cherry Tomatoes"], 50, "g"),
          },
          {
            ingredient_id: ingredientMap["Olive Oil"].id,
            quantity: 10,
            unit: "g",
            ...calcContributions(ingredientMap["Olive Oil"], 10, "g"),
          },
        ],
      },
      tags: {
        create: [
          { tag_id: tagMap["High Protein"].id, is_auto_assigned: true },
          { tag_id: tagMap["Low Carb"].id, is_auto_assigned: true },
          { tag_id: tagMap["Keto"].id, is_auto_assigned: true },
          { tag_id: tagMap["Gluten Free"].id, is_auto_assigned: true },
          { tag_id: tagMap["Dairy Free"].id, is_auto_assigned: true },
        ],
      },
    },
  });

  // --- Meal 3: Overnight Oats ---
  const meal3 = await prisma.meal.create({
    data: {
      name: "Blueberry Banana Overnight Oats",
      description: "Prep the night before for a quick, nutritious breakfast.",
      type: MealType.BREAKFAST,
      protein_grams: 18,
      carb_grams: 62,
      fat_grams: 8,
      serving_size: 350,
      serving_unit: "g",
      estimated_time_to_prepare_min: 5,
      recipe_instructions: `1. Add oats to a jar or bowl.\n2. Pour in milk, stir to combine.\n3. Top with blueberries and sliced banana.\n4. Cover and refrigerate overnight.\n5. Enjoy cold in the morning.`,
      is_public: true,
      is_approved: true,
      created_by: admin.id,
      ingredients: {
        create: [
          {
            ingredient_id: ingredientMap["Rolled Oats"].id,
            quantity: 80,
            unit: "g",
            ...calcContributions(ingredientMap["Rolled Oats"], 80, "g"),
          },
          {
            ingredient_id: ingredientMap["Milk (whole)"].id,
            quantity: 200,
            unit: "g",
            ...calcContributions(ingredientMap["Milk (whole)"], 200, "g"),
          },
          {
            ingredient_id: ingredientMap["Blueberries"].id,
            quantity: 50,
            unit: "g",
            ...calcContributions(ingredientMap["Blueberries"], 50, "g"),
          },
          {
            ingredient_id: ingredientMap["Banana"].id,
            quantity: 60,
            unit: "g",
            ...calcContributions(ingredientMap["Banana"], 60, "g"),
          },
          {
            ingredient_id: ingredientMap["Greek Yogurt (plain)"].id,
            quantity: 100,
            unit: "g",
            ...calcContributions(
              ingredientMap["Greek Yogurt (plain)"],
              100,
              "g",
            ),
          },
        ],
      },
      tags: {
        create: [
          { tag_id: tagMap["Quick"].id, is_auto_assigned: true },
          { tag_id: tagMap["Vegetarian"].id, is_auto_assigned: true },
          { tag_id: tagMap["Meal Prep"].id },
        ],
      },
    },
  });

  // --- Meal 4: Scrambled Eggs ---
  const meal4 = await prisma.meal.create({
    data: {
      name: "Scrambled Eggs with Spinach",
      description:
        "A fast, filling breakfast rich in protein and micronutrients.",
      type: MealType.BREAKFAST,
      protein_grams: 28,
      carb_grams: 4,
      fat_grams: 22,
      serving_size: 250,
      serving_unit: "g",
      estimated_time_to_prepare_min: 10,
      recipe_instructions: `1. Whisk eggs with a pinch of salt.\n2. Heat olive oil in a non-stick pan over medium-low heat.\n3. Add spinach and cook until wilted, about 1 minute.\n4. Pour in eggs and gently fold until just set.\n5. Serve immediately.`,
      is_public: true,
      is_approved: true,
      created_by: admin.id,
      ingredients: {
        create: [
          {
            ingredient_id: ingredientMap["Eggs"].id,
            quantity: 3,
            unit: "pcs",
            ...calcContributions(ingredientMap["Eggs"], 3, "pcs"),
          },
          {
            ingredient_id: ingredientMap["Spinach"].id,
            quantity: 40,
            unit: "g",
            ...calcContributions(ingredientMap["Spinach"], 40, "g"),
          },
          {
            ingredient_id: ingredientMap["Olive Oil"].id,
            quantity: 10,
            unit: "g",
            ...calcContributions(ingredientMap["Olive Oil"], 10, "g"),
          },
        ],
      },
      tags: {
        create: [
          { tag_id: tagMap["High Protein"].id, is_auto_assigned: true },
          { tag_id: tagMap["Low Carb"].id, is_auto_assigned: true },
          { tag_id: tagMap["Quick"].id, is_auto_assigned: true },
          { tag_id: tagMap["Vegetarian"].id, is_auto_assigned: true },
          { tag_id: tagMap["Gluten Free"].id, is_auto_assigned: true },
          { tag_id: tagMap["Keto"].id, is_auto_assigned: true },
        ],
      },
    },
  });

  console.log(`✅ 4 meals created`);

  // ----------------------------------------------------------------
  // 8. UNIT CONVERSIONS
  // ----------------------------------------------------------------
  const conversions = [
    { from_unit: "kg", to_unit: "g", conversion_factor: 1000 },
    { from_unit: "g", to_unit: "kg", conversion_factor: 0.001 },
    { from_unit: "lb", to_unit: "g", conversion_factor: 453.592 },
    { from_unit: "g", to_unit: "lb", conversion_factor: 0.00220462 },
    { from_unit: "oz", to_unit: "g", conversion_factor: 28.3495 },
    { from_unit: "g", to_unit: "oz", conversion_factor: 0.035274 },
    { from_unit: "cup", to_unit: "ml", conversion_factor: 240 },
    { from_unit: "ml", to_unit: "cup", conversion_factor: 0.00416667 },
    { from_unit: "tbsp", to_unit: "ml", conversion_factor: 15 },
    { from_unit: "tsp", to_unit: "ml", conversion_factor: 5 },
    { from_unit: "l", to_unit: "ml", conversion_factor: 1000 },
    { from_unit: "ml", to_unit: "l", conversion_factor: 0.001 },
  ];

  await Promise.all(
    conversions.map((c) =>
      prisma.unitConversion.upsert({
        where: {
          from_unit_to_unit: { from_unit: c.from_unit, to_unit: c.to_unit },
        },
        update: {},
        create: c,
      }),
    ),
  );
  console.log(`✅ ${conversions.length} unit conversions`);

  // ----------------------------------------------------------------
  // 9. SAMPLE DAILY LOG for test user
  // ----------------------------------------------------------------
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  await prisma.dailyLog.upsert({
    where: { user_id_date: { user_id: testUser.id, date: today } },
    update: {},
    create: {
      user_id: testUser.id,
      date: today,
      total_calories: 670,
      total_protein: 46,
      total_carbs: 66,
      total_fat: 30,
      meals: {
        create: [
          {
            meal_id: meal3.id,
            meal_type: MealType.BREAKFAST,
            portion_multiplier: 1.0,
          },
          {
            meal_id: meal1.id,
            meal_type: MealType.LUNCH,
            portion_multiplier: 0.8,
          },
        ],
      },
    },
  });
  console.log(`✅ Sample daily log for test user`);

  // ----------------------------------------------------------------
  // 10. FAVORITES & RATINGS for test user
  // ----------------------------------------------------------------
  await prisma.favoriteMeal.createMany({
    data: [
      { user_id: testUser.id, meal_id: meal1.id },
      { user_id: testUser.id, meal_id: meal3.id },
    ],
    skipDuplicates: true,
  });

  await prisma.mealRating.createMany({
    data: [
      { user_id: testUser.id, meal_id: meal1.id, rate: 5 },
      { user_id: testUser.id, meal_id: meal3.id, rate: 4 },
    ],
    skipDuplicates: true,
  });
  console.log(`✅ Favorites and ratings`);

  // ----------------------------------------------------------------
  // 11. INGREDIENT ALTERNATIVES
  // ----------------------------------------------------------------
  await prisma.ingredientAlternative.createMany({
    data: [
      {
        ingredient_id: ingredientMap["Chicken Breast"].id,
        alt_ingredient_id: ingredientMap["Salmon Fillet"].id,
      },
      {
        ingredient_id: ingredientMap["Chicken Breast"].id,
        alt_ingredient_id: ingredientMap["Tuna (canned)"].id,
      },
      {
        ingredient_id: ingredientMap["Brown Rice (cooked)"].id,
        alt_ingredient_id: ingredientMap["Quinoa (cooked)"].id,
      },
      {
        ingredient_id: ingredientMap["Milk (whole)"].id,
        alt_ingredient_id: ingredientMap["Greek Yogurt (plain)"].id,
      },
    ],
    skipDuplicates: true,
  });
  console.log(`✅ Ingredient alternatives`);

  console.log("\n🎉 Seeding complete!");
  console.log("─────────────────────────────────");
  console.log("user   → email         / password");
  console.log("Admin  → admin@app.com / Admin@123456");
  console.log("User   → user@app.com  / User@123456");
  console.log("─────────────────────────────────");
}

main()
  .catch(async (e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
