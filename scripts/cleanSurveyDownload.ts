/**
 * Cleans USDA FNDDS survey data into Fitbite ingredient format.
 * Run: bun scripts/cleanSurveyDownload.ts
 * Output: data/CleanSurveyDownload.json
 */
import fs from "fs";
import path from "path";
import { mapRawPortion, dedupePortions, type PortionUnit } from "./portionUnitMapper";

// WWEIA category → Fitbite ingredient_type
const CATEGORY_MAP: Record<string, string> = {
  "Apple juice": "Beverage", "Apples": "Fruit", "Bacon": "Protein",
  "Bagels and English muffins": "Grain", "Bananas": "Fruit",
  "Bean, pea, legume dishes": "Protein", "Beans, peas, legumes": "Protein",
  "Beef, excludes ground": "Protein", "Beer": "Beverage",
  "Biscuits, muffins, quick breads": "Grain",
  "Blueberries and other berries": "Fruit", "Bottled water": "Beverage",
  "Broccoli": "Vegetable", "Burgers": "Protein",
  "Butter and animal fats": "Fat & Oil", "Cabbage": "Vegetable",
  "Cakes and pies": "Grain", "Candy containing chocolate": "Condiment",
  "Candy not containing chocolate": "Condiment", "Carrots": "Vegetable",
  "Cereal bars": "Grain", "Cheese": "Dairy",
  "Chicken patties, nuggets and tenders": "Protein",
  "Chicken, whole pieces": "Protein", "Citrus fruits": "Fruit",
  "Citrus juice": "Beverage", "Coffee": "Beverage",
  "Cold cuts and cured meats": "Protein",
  "Coleslaw, non-lettuce salads": "Vegetable",
  "Cookies and brownies": "Grain", "Corn": "Vegetable",
  "Cottage/ricotta cheese": "Dairy", "Crackers, excludes saltines": "Grain",
  "Cream and cream substitutes": "Dairy",
  "Cream cheese, sour cream, whipped cream": "Dairy",
  "Diet soft drinks": "Beverage", "Diet sport and energy drinks": "Beverage",
  "Dips, gravies, other sauces": "Condiment",
  "Doughnuts, sweet rolls, pastries": "Grain", "Dried fruits": "Fruit",
  "Eggs and omelets": "Protein", "Enhanced water": "Beverage",
  "Fish": "Protein", "Flavored milk, lowfat": "Dairy",
  "Flavored milk, nonfat": "Dairy", "Flavored milk, reduced fat": "Dairy",
  "Flavored milk, whole": "Dairy",
  "Flavored or carbonated water": "Beverage", "Frankfurters": "Protein",
  "French fries and other fried white potatoes": "Vegetable",
  "Fried vegetables": "Vegetable", "Fruit drinks": "Beverage",
  "Gelatins, ices, sorbets": "Condiment", "Grapes": "Fruit",
  "Grits and other cooked cereals": "Grain", "Ground beef": "Protein",
  "Ice cream and frozen dairy desserts": "Dairy",
  "Jams, syrups, toppings": "Condiment", "Lamb, goat, game": "Protein",
  "Lettuce and lettuce salads": "Vegetable",
  "Liquor and cocktails": "Beverage", "Liver and organ meats": "Protein",
  "Macaroni and cheese": "Grain", "Mango and papaya": "Fruit",
  "Margarine": "Fat & Oil", "Mayonnaise": "Fat & Oil",
  "Meat mixed dishes": "Protein", "Melons": "Fruit",
  "Milk shakes and other dairy drinks": "Beverage",
  "Milk, lowfat": "Dairy", "Milk, nonfat": "Dairy",
  "Milk, reduced fat": "Dairy", "Milk, whole": "Dairy",
  "Mustard and other condiments": "Condiment", "Nachos": "Grain",
  "Nutrition bars": "Grain", "Nutritional beverages": "Beverage",
  "Nuts and seeds": "Fat & Oil", "Oatmeal": "Grain",
  "Olives, pickles, pickled vegetables": "Condiment", "Onions": "Vegetable",
  "Other dark green vegetables": "Vegetable", "Other diet drinks": "Beverage",
  "Other fruit juice": "Beverage",
  "Other fruits and fruit salads": "Fruit",
  "Other red and orange vegetables": "Vegetable",
  "Other starchy vegetables": "Vegetable",
  "Other vegetables and combinations": "Vegetable",
  "Pancakes, waffles, French toast": "Grain",
  "Pasta mixed dishes, excludes macaroni and cheese": "Grain",
  "Pasta sauces, tomato-based": "Condiment",
  "Pasta, noodles, cooked grains": "Grain", "Peaches and nectarines": "Fruit",
  "Pears": "Fruit", "Pineapple": "Fruit", "Pizza": "Grain",
  "Plant-based milk": "Dairy", "Plant-based yogurt": "Dairy",
  "Popcorn": "Grain", "Pork": "Protein", "Potato chips": "Grain",
  "Poultry mixed dishes": "Protein", "Pretzels/snack mix": "Grain",
  "Protein and nutritional powders": "Protein", "Pudding": "Grain",
  "Ready-to-eat cereal, higher sugar (>21.2g/100g)": "Grain",
  "Ready-to-eat cereal, lower sugar (=<21.2g/100g)": "Grain",
  "Rice": "Grain", "Rice mixed dishes": "Grain", "Rolls and buns": "Grain",
  "Salad dressings and vegetable oils": "Fat & Oil",
  "Saltine crackers": "Grain", "Sausages": "Protein",
  "Shellfish": "Protein",
  "Smoothies and grain drinks": "Beverage", "Soft drinks": "Beverage",
  "Soups, broth-based": "Protein", "Soups, cream-based": "Dairy",
  "Soy and meat-alternative products": "Protein",
  "Soy-based condiments": "Condiment", "Spinach": "Vegetable",
  "Sport and energy drinks": "Beverage", "Strawberries": "Fruit",
  "String beans": "Vegetable", "Sugar substitutes": "Condiment",
  "Sugars and honey": "Condiment", "Tap water": "Beverage",
  "Tea": "Beverage", "Tomato-based condiments": "Condiment",
  "Tomatoes": "Vegetable", "Tortilla, corn, other chips": "Grain",
  "Tortillas": "Grain", "Turkey, duck, other poultry": "Protein",
  "Turnovers and other grain-based items": "Grain",
  "Vegetable dishes": "Vegetable", "Vegetable juice": "Beverage",
  "White potatoes, baked or boiled": "Vegetable", "Wine": "Beverage",
  "Yeast breads": "Grain", "Yogurt, Greek": "Dairy",
  "Yogurt, regular": "Dairy",
  "Fried rice and lo/chow mein": "Grain",
};

// Words that should stay lowercase in title case
const LOWERCASE_WORDS = new Set([
  "a","an","the","and","or","but","in","on","at","to","for","of",
  "with","by","as","into","up","out","w/o",
]);

function titleCasePart(part: string): string {
  return part
    .trim()
    .split(" ")
    .map((word, i) => {
      const lower = word.toLowerCase();
      if (i > 0 && LOWERCASE_WORDS.has(lower)) return lower;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

function simplifyName(raw: string): string | null {
  let name = raw;

  // Remove "Ns as to X" clauses (Not Specified As To) — these are ambiguous entries
  // e.g. "Chicken, Ns as to Part and Cooking Method, Ns as to Skin Eaten"
  if (/\bns as to\b/i.test(name)) {
    name = name.replace(/,?\s*Ns as to [^,]+/gi, "").trim();
  }

  // Remove sourcing qualifiers users don't care about
  name = name
    .replace(/,?\s*From Raw\b/gi, "")
    .replace(/,?\s*From Pre-cooked\b/gi, "")
    .replace(/,?\s*From Fast Food\s*\/?.*$/gi, "")
    .replace(/,?\s*From Restaurant\b/gi, "")
    .replace(/,?\s*Home Recipe\b/gi, "")
    .replace(/\bBaked,?\s*Broiled,?\s*Or\s*Roasted\b/gi, "Baked or Roasted")
    .replace(/\bSkin Not Eaten\b/gi, "Without Skin")
    .replace(/\bSkin Eaten\b/gi, "With Skin")
    .replace(/\bWith Marinade\b/gi, "Marinated")
    .replace(/\s*,\s*,\s*/g, ", ")  // clean up double commas
    .replace(/,\s*$/, "")            // trailing comma
    .trim();

  // Skip if still too verbose (> 80 chars) — these are edge cases too complex to simplify
  if (name.length > 80) return null;

  // Skip pure "NFS" entries — they add no real information
  if (/^[^,]+,?\s*NFS$/i.test(name)) return null;

  return name;
}

function findEachGrams(
  foodDescription: string,
  portions: { unit: string; gram_weight: number }[],
): number | null {
  const keyword = (foodDescription.split(",")[0] ?? foodDescription).trim().toLowerCase();
  return (
    portions.find((p) => p.unit.toLowerCase() === `1 ${keyword}`)?.gram_weight ??
    portions.find((p) => /^1 (fruit|whole)$/i.test(p.unit))?.gram_weight ??
    portions.find((p) => /^1 medium$/i.test(p.unit))?.gram_weight ??
    portions.find((p) => /^1 regular$/i.test(p.unit))?.gram_weight ??
    null
  );
}

function cleanName(raw: string): string | null {
  const simplified = simplifyName(raw);
  if (!simplified) return null;

  // Title-case each comma-separated part
  return simplified
    .split(",")
    .map((part) => {
      const cleaned = titleCasePart(part);
      // Preserve parenthetical contents casing (e.g. "(2%)")
      return cleaned.replace(/\(([^)]+)\)/g, (_, inner) => `(${inner})`);
    })
    .join(", ");
}

function getNutrient(
  foodNutrients: { nutrient: { id: number }; amount: number }[],
  id: number,
): number {
  return foodNutrients.find((n) => n.nutrient?.id === id)?.amount ?? 0;
}

const raw = JSON.parse(
  fs.readFileSync(path.resolve("data/surveyDownload.json"), "utf-8"),
);
const foods = raw.SurveyFoods as {
  description: string;
  foodNutrients: { nutrient: { id: number }; amount: number }[];
  foodPortions: { portionDescription: string; gramWeight: number }[];
  wweiaFoodCategory: { wweiaFoodCategoryDescription: string };
}[];

const seenNames = new Set<string>();
const output: object[] = [];
let skipped = 0;

let totalRawPortions = 0;
let totalMappedPortions = 0;
const unitCounts: Record<PortionUnit, number> = {
  cup: 0, tbsp: 0, tsp: 0, fl_oz: 0, ml: 0, l: 0, pcs: 0,
};

for (const food of foods) {
  const category = food.wweiaFoodCategory?.wweiaFoodCategoryDescription ?? "";
  const ingredient_type = CATEGORY_MAP[category];

  if (!ingredient_type) { skipped++; continue; }
  if (!food.foodNutrients?.length) { skipped++; continue; }

  const calories = getNutrient(food.foodNutrients, 1008);
  if (calories <= 0 && getNutrient(food.foodNutrients, 1003) <= 0) {
    skipped++;
    continue;
  }

  const name = cleanName(food.description);
  if (!name) { skipped++; continue; }
  if (seenNames.has(name)) { skipped++; continue; }
  seenNames.add(name);

  const rawPortions = (food.foodPortions ?? [])
    .filter(
      (p) =>
        p.gramWeight > 0 &&
        p.portionDescription &&
        p.portionDescription !== "Quantity not specified",
    )
    .map((p) => ({ unit: p.portionDescription, gram_weight: p.gramWeight }));

  totalRawPortions += rawPortions.length;

  const mapped = rawPortions
    .map((p) => mapRawPortion(p.unit, p.gram_weight))
    .filter((p): p is NonNullable<typeof p> => p !== null);

  const portions = dedupePortions(mapped);

  // Last-resort count-based fallback: only used when the mapping/dedup pass
  // produced no "pcs" entry at all for this ingredient.
  const eachGrams = findEachGrams(food.description, rawPortions);
  if (eachGrams && !portions.find((p) => p.unit === "pcs")) {
    portions.push({
      unit: "pcs",
      label: (food.description.split(",")[0] ?? "Each").trim(),
      gram_weight: eachGrams,
    });
  }

  totalMappedPortions += portions.length;
  for (const p of portions) unitCounts[p.unit]++;

  output.push({
    name,
    ingredient_type,
    calories_per_100g: Math.round(calories * 10) / 10,
    protein_per_100g:  Math.round(getNutrient(food.foodNutrients, 1003) * 10) / 10,
    fat_per_100g:      Math.round(getNutrient(food.foodNutrients, 1004) * 10) / 10,
    carbs_per_100g:    Math.round(getNutrient(food.foodNutrients, 1005) * 10) / 10,
    fiber_per_100g:    Math.round(getNutrient(food.foodNutrients, 1079) * 10) / 10,
    base_unit_weight:  100,
    ...(portions.length > 0 && { portions }),
  });
}

fs.writeFileSync(
  path.resolve("data/CleanSurveyDownload.json"),
  JSON.stringify(output, null, 2),
);

console.log(`✅ ${output.length} foods written to data/CleanSurveyDownload.json`);
console.log(`⏭  ${skipped} skipped (baby food, unmapped categories, zero-calorie water, duplicates)`);
console.log(
  `\n🥄 Portions: ${totalMappedPortions}/${totalRawPortions} raw rows mapped to canonical units ` +
    `(${totalRawPortions - totalMappedPortions} dropped as noise/brand/redundant-oz/duplicate)`,
);
console.log("   Canonical unit counts:", unitCounts);
console.log(`\nSample names:`);
(output as any[]).slice(0, 15).forEach((f) => console.log(`  - ${f.name}`));
