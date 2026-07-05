import type { MealType, PrismaClient } from "@prisma/client";
import { MACRO_RATIOS_PUBLIC } from "../../api/goals/goal.helper";
import type { IRecipeRepository, RecipeCard } from "../interfaces/IRecipeRepository";

const PREP_TIME_CAP: Record<string, number | null> = {
  BEGINNER:     30,
  INTERMEDIATE: 60,
  ADVANCED:     null,
};

const RECIPE_SELECT = {
  id: true,
  name: true,
  type: true,
  image_key: true,
  estimated_time_to_prepare_min: true,
  recipe_instructions: true,
  protein_grams: true,
  carb_grams: true,
  fat_grams: true,
  serving_size: true,
  serving_unit: true,
  tags: {
    select: {
      tag: { select: { id: true, name: true } },
    },
  },
  ingredients: {
    select: {
      quantity: true,
      unit: true,
      ingredient: { select: { id: true, name: true, emoji: true } },
    },
  },
} as const;

function toCard(m: any): RecipeCard {
  return {
    id: m.id,
    name: m.name,
    type: m.type,
    image_key: m.image_key,
    estimated_time_to_prepare_min: m.estimated_time_to_prepare_min,
    recipe_instructions: m.recipe_instructions,
    protein_grams: m.protein_grams,
    carb_grams: m.carb_grams,
    fat_grams: m.fat_grams,
    serving_size: m.serving_size,
    serving_unit: m.serving_unit,
    calories: Math.round(m.protein_grams * 4 + m.carb_grams * 4 + m.fat_grams * 9),
    tags: m.tags.map((t: any) => t.tag),
    ingredients: m.ingredients.map((i: any) => ({
      quantity: i.quantity,
      unit: i.unit,
      id: i.ingredient.id,
      name: i.ingredient.name,
      emoji: i.ingredient.emoji,
    })),
  };
}

export class PrismaRecipeRepository implements IRecipeRepository {
  constructor(private db: PrismaClient) {}

  async getFeatured(date: Date, type?: string, count = 4): Promise<RecipeCard[]> {
    const where = {
      visibility: { is_public: true },
      ...(type && { type: type as MealType }),
    };

    const total = await this.db.meal.count({ where });
    if (total === 0) return [];

    const dateSeed = parseInt(date.toISOString().slice(0, 10).replace(/-/g, ""));
    const skip = total > count ? dateSeed % (total - count + 1) : 0;

    const meals = await this.db.meal.findMany({
      where,
      orderBy: { id: "asc" },
      skip,
      take: count,
      select: RECIPE_SELECT,
    });

    return meals.map(toCard);
  }

  async getRecommended(user_id: string, type?: string, count = 10): Promise<RecipeCard[]> {
    const [goals, profile] = await Promise.all([
      this.db.userGoals.findUnique({
        where: { user_id },
        select: { daily_calorie_target: true, dietary_type: true },
      }),
      this.db.userProfile.findUnique({
        where: { user_id },
        select: { cooking_skill: true },
      }),
    ]);

    const daily_calories = goals?.daily_calorie_target ?? 2000;
    const dietary_type   = goals?.dietary_type ?? "BALANCED";
    const cooking_skill  = profile?.cooking_skill ?? "INTERMEDIATE";
    const max_prep       = PREP_TIME_CAP[cooking_skill] ?? null;

    const [disliked_ids, allergen_ids] = await Promise.all([
      this._getDislikedIngredientIds(user_id),
      this._getAllergenIngredientIds(user_id),
    ]);
    const excluded_ids = [...new Set([...disliked_ids, ...allergen_ids])];

    const candidates = await this.db.meal.findMany({
      where: {
        OR: [{ visibility: { is_public: true } }, { created_by: user_id }],
        ...(type && { type: type as MealType }),
        ...(max_prep !== null && { estimated_time_to_prepare_min: { lte: max_prep } }),
        ...(excluded_ids.length > 0 && {
          NOT: { ingredients: { some: { ingredient_id: { in: excluded_ids } } } },
        }),
      },
      select: RECIPE_SELECT,
      take: 100,
    });

    const ratios    = MACRO_RATIOS_PUBLIC[dietary_type as keyof typeof MACRO_RATIOS_PUBLIC]
                      ?? MACRO_RATIOS_PUBLIC["BALANCED"];
    const slot_cal     = daily_calories / 4;
    const slot_protein = (slot_cal * ratios.protein) / 100 / 4;
    const slot_carbs   = (slot_cal * ratios.carbs)   / 100 / 4;
    const slot_fat     = (slot_cal * ratios.fat)     / 100 / 9;

    return candidates
      .map((m) => {
        const cal   = m.protein_grams * 4 + m.carb_grams * 4 + m.fat_grams * 9;
        const score =
          0.4 * Math.abs(cal             - slot_cal)     / (slot_cal     || 1) +
          0.3 * Math.abs(m.protein_grams - slot_protein) / (slot_protein || 1) +
          0.2 * Math.abs(m.carb_grams    - slot_carbs)   / (slot_carbs   || 1) +
          0.1 * Math.abs(m.fat_grams     - slot_fat)     / (slot_fat     || 1);
        return { ...toCard(m), _score: score };
      })
      .sort((a, b) => a._score - b._score)
      .slice(0, count)
      .map(({ _score, ...m }) => m);
  }

  private async _getDislikedIngredientIds(user_id: string): Promise<string[]> {
    const prefs = await this.db.userIngredientPreference.findMany({
      where: { user_id, is_disliked: true },
      select: { ingredient_id: true },
    });
    return prefs.map((p) => p.ingredient_id);
  }

  private async _getAllergenIngredientIds(user_id: string): Promise<string[]> {
    const userAllergies = await this.db.userAllergy.findMany({
      where: { user_id },
      select: { allergy: { select: { name: true } } },
    });
    if (!userAllergies.length) return [];

    const allergenNames = userAllergies.map((a) => a.allergy.name);
    const conditions: object[] = [];

    for (const name of allergenNames) {
      switch (name) {
        case "Dairy":     conditions.push({ type: { name: "Dairy" } }); break;
        case "Gluten":    conditions.push({ type: { name: "Grain" } }); break;
        case "Eggs":      conditions.push({ name: { contains: "egg",    mode: "insensitive" } }); break;
        case "Peanuts":   conditions.push({ name: { contains: "peanut", mode: "insensitive" } }); break;
        case "Nuts":
          for (const kw of ["almond","walnut","cashew","pecan","hazelnut","pistachio","macadamia","brazil nut","pine nut"])
            conditions.push({ name: { contains: kw, mode: "insensitive" } });
          break;
        case "Fish":
          for (const kw of ["salmon","tuna","cod","tilapia","mackerel","sardine","anchovy","trout","herring","halibut"])
            conditions.push({ name: { contains: kw, mode: "insensitive" } });
          break;
        case "Shellfish":
          for (const kw of ["shrimp","prawn","crab","lobster","mussel","clam","scallop","oyster"])
            conditions.push({ name: { contains: kw, mode: "insensitive" } });
          break;
        case "Soy":
          for (const kw of ["soy","tofu","tempeh","edamame","miso"])
            conditions.push({ name: { contains: kw, mode: "insensitive" } });
          break;
      }
    }

    if (!conditions.length) return [];
    const ingredients = await this.db.ingredient.findMany({
      where: { OR: conditions as any },
      select: { id: true },
    });
    return ingredients.map((i) => i.id);
  }
}
