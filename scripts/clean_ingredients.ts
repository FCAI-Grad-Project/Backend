/**
 * Rules-based ingredient cleaner — no API required.
 * Run:  bun scripts/clean_ingredients.ts
 *
 * Outputs:
 *   data/ingredients_clean.json   — use this in seed.ts instead of ingredients.json
 *   data/ingredients_dropped.json — review what was removed
 */

import fs from "fs";
import path from "path";

interface Ingredient {
  name: string;
  ingredient_type: string;
  calories_per_100g: number;
  protein_per_100g: number;
  fat_per_100g: number;
  carbs_per_100g: number;
  fiber_per_100g: number;
  base_unit_weight?: number;
}

// ─── Phase 1: Drop rules ─────────────────────────────────────────────────────

// Case-insensitive substring → reason
const DROP_SUBSTRINGS: [string, string][] = [
  // Industrial / lab variants
  ["anhydrous",              "industrial variant"],
  ["glucose reduced",        "industrial variant"],
  ["glucose-reduced",        "industrial variant"],
  ["debranned",              "industrial variant"],
  ["defatted",               "industrial variant"],
  ["hydrogenated",           "industrial/processed fat"],
  ["interesterified",        "industrial fat"],
  ["not reconstituted",      "preparation step, not an ingredient"],
  // Processing sub-steps not useful standalone
  ["dried, flakes",          "processing sub-step"],
  ["dried, powder, stabilized", "processing sub-step"],
  ["dried, stabilized",      "processing sub-step"],
  ["frozen, salted",         "industrial variant"],
  ["frozen, sugared",        "industrial variant"],
  ["frozen, pasteurized",    "industrial variant"],
  // USDA cut-level over-specificity
  ["separable lean only",    "overly specific cut"],
  ["separable lean and fat", "overly specific cut"],
  ["trimmed to",             "overly specific cut"],
  // Australian/imported grass-fed variants (hundreds of near-identical entries)
  ["australian, imported",   "import-specific variant"],
  // Fish oils (not a cooking food ingredient)
  ["fish oil,",              "fish oil"],
  // Known brands (case-insensitive handled below)
  ["uncle ben",              "branded product"],
  ["malt-o-meal",            "branded product"],
  ["stove top stuffing",     "branded product"],
  ["birds eye",              "branded product"],
  ["kraft ",                 "branded product"],
  ["oscar mayer",            "branded product"],
  ["general mills",          "branded product"],
  ["kellogg",                "branded product"],
  ["post toasties",          "branded product"],
  ["quaker puffed",          "branded product"],
  ["barbara's puffins",      "branded product"],
  ["familia",                "branded product (cereal)"],
  // Fast food
  ["mcdonald's",             "fast food item"],
  ["burger king",            "fast food item"],
  ["pizza hut",              "fast food item"],
];

// Regex-based drops (run on lowercased name)
const DROP_PATTERNS: [RegExp, string][] = [
  // Branded ready-to-eat cereals: "Cereals ready-to-eat, BRANDNAME, ..."
  // A word in all-caps (≥3 chars) right after "cereals" = brand
  [/^cereals ready-to-eat,\s+[A-Z]{3}/, "branded cereal"],
  // Salad dressings with brand names embedded
  [/salad dressing,\s+kraft/i, "branded product"],
];

function dropReason(name: string): string | null {
  const lower = name.toLowerCase();
  for (const [substr, reason] of DROP_SUBSTRINGS) {
    if (lower.includes(substr.toLowerCase())) return reason;
  }
  for (const [rx, reason] of DROP_PATTERNS) {
    // Run on ORIGINAL name so [A-Z]{3} brand patterns match
    if (rx.test(name)) return reason;
  }
  return null;
}

// ─── Phase 2: Strip noise from name ─────────────────────────────────────────

const NOISE_PATTERNS: RegExp[] = [
  /\s*\(Includes foods for USDA['']?s? Food Distribution Program\)/gi,
  /,?\s*vitamin\s+[A-Z]\s+fortified/gi,
  /,?\s*without added vitamin\s+[A-Z]/gi,
  /,?\s*with added solution/gi,
  /,?\s*\(USDA[^)]*\)/gi,
  /,?\s*NFS\b/g,
  // Enrichment markers — dedup handles the distinction, strip both
  /,?\s*unenriched/gi,
  /,?\s*enriched(?!,?\s*flour)/gi,        // keep "enriched flour"
  // USDA cut modifiers with no user value
  /,?\s*broiler\s+or\s+fryers/gi,
  /,?\s*skinless,?\s*boneless/gi,
  /,?\s*boneless,?\s*skinless/gi,
  /,?\s*meat\s+only/gi,
  /,?\s*whole,?\s*fresh/gi,
  /,?\s*whole\b(?=,|$)/gi,               // "Egg, whole" → "Egg"
  // Grain-size noise
  /,?\s*(long|medium|short)-grain/gi,
  /,?\s*precooked\s+or\s+instant/gi,
  /,?\s*parboiled/gi,
  /,?\s*regular\b(?=,|$)/gi,
  // Intermediate cooking qualifier before specific method
  /,?\s*cooked\b(?=,)/gi,                // "Egg, cooked, fried" → "Egg, fried"
  // "dry heat" / "moist heat" → just say "Cooked"
  /,?\s*dry\s+heat/gi,
  /,?\s*moist\s+heat/gi,
  // "raw, fresh" → "raw" (fresh is redundant when raw)
  /\braw,?\s*fresh\b/gi,
  // "without salt" → "unsalted" handled in post-processing
  // "with salt" → strip (implied when "salted" is already in name)
  /,?\s*with\s+salt\b(?=,|$)/gi,
  // "Cereals ready-to-eat" prefix → strip and let inversion handle
  /^Cereals\s+ready-to-eat,\s*/i,
  // Mixed species noise
  /,?\s*mixed\s+species/gi,
  // Common parenthetical notes
  /\s*\([^)]{30,}\)/g,                   // strip long parentheticals
];

function stripNoise(name: string): string {
  let n = name;
  for (const rx of NOISE_PATTERNS) n = n.replace(rx, "");
  // Friendly substitutions
  n = n.replace(/\bwithout\s+salt\b/gi, "unsalted");
  // Fix spacing issues from informal source ("rice , grains" → "rice, grains")
  n = n.replace(/\s+,/g, ",").replace(/\s*,\s*/g, ", ");
  // Clean up doubled/trailing commas and spaces
  n = n.replace(/,\s*,+/g, ", ").replace(/,\s*$/g, "").replace(/\s{2,}/g, " ").trim();
  return n;
}

// ─── Phase 3: Name inversion ─────────────────────────────────────────────────
//
// USDA uses "FoodGroup, Item, Descriptor, CookingMethod"
// We want:  "Descriptor Item, CookingMethod"
//
// Special: when main word is a USDA food-group label (Nuts, Seeds, Fish, etc.)
//          the first qualifier is the actual food name — strip the group label.

const COOKING_STATES = new Set([
  "raw", "cooked", "prepared", "fried", "boiled", "hard-boiled", "soft-boiled",
  "poached", "scrambled",
  "roasted", "grilled", "baked", "steamed", "smoked",
  "dried", "canned", "pickled", "fermented",
  "braised", "broiled", "stewed", "sauteed", "microwaved",
  "toasted", "fresh", "frozen",
]);

// Animal body parts / cuts — should follow the main animal word, not precede it
// "Chicken, Breast, Braised" → "Chicken Breast, Braised"  (NOT "Breast Chicken")
const BODY_PART_CUTS = new Set([
  "breast", "thigh", "wing", "drumstick", "leg", "rib", "loin", "shoulder",
  "neck", "back", "belly", "flank", "shank", "chuck", "round", "sirloin",
  "tenderloin", "brisket", "rump", "strip", "filet", "fillet",
  "liver", "heart", "kidney", "tongue", "brain", "giblets", "tripe", "roll",
]);

// USDA category/group labels that are not part of the food name
const USDA_GROUP_WORDS = new Set([
  "nuts", "seeds", "fish", "shellfish", "game", "game meat",
  "cereals", "legumes", "fats", "oils", "sweets", "snacks", "beverages",
]);

const LOWER_WORDS = new Set(["a", "an", "the", "and", "or", "of", "with", "in", "on", "at", "to", "for", "from", "by"]);

function toTitleCase(s: string): string {
  return s.split(" ").map((word, i) => {
    const base = word.replace(/,$/, "");
    const comma = word.endsWith(",") ? "," : "";
    if (i > 0 && LOWER_WORDS.has(base.toLowerCase())) return base.toLowerCase() + comma;
    return base.charAt(0).toUpperCase() + base.slice(1).toLowerCase() + comma;
  }).join(" ");
}

function invertName(stripped: string): string {
  // Fix spacing then apply initial title case
  const n = toTitleCase(stripped.trim());
  const parts = n.split(", ").map(p => p.trim()).filter(Boolean);

  if (parts.length === 1) return parts[0]!;

  let main = parts[0]!;
  let rest = parts.slice(1);

  // If main is a USDA group word, drop it — the first qualifier is the real food
  if (USDA_GROUP_WORDS.has(main.toLowerCase())) {
    // "Nuts, Almonds, Dry Roasted" → treat "Almonds" as main, "Dry Roasted" as rest
    main = rest[0] ?? "";
    rest = rest.slice(1);
    if (!main) return n; // nothing left
  }

  // If qualifier already contains the main word, just use qualifier (avoids "Clarified Butter Butter")
  const qualText = rest.join(" ").toLowerCase();
  if (qualText.includes(main.toLowerCase())) {
    return toTitleCase(rest.join(", "));
  }

  const cooking = rest.filter(p => COOKING_STATES.has(p.toLowerCase()));
  const quals   = rest.filter(p => !COOKING_STATES.has(p.toLowerCase()));

  if (quals.length === 0 && cooking.length === 0) return main;

  // "Egg, Fried" → "Fried Egg"
  if (quals.length === 0 && cooking.length === 1) return `${toTitleCase(cooking[0]!)} ${main}`;

  // "Egg, Hard-Boiled, Dried" → keep main first with everything after
  if (quals.length === 0) return `${main}, ${cooking.map(toTitleCase).join(", ")}`;

  // Body part cuts stay AFTER the main animal word
  // "Chicken, Breast, Braised" → "Chicken Breast, Braised"
  if (quals.length >= 1 && BODY_PART_CUTS.has(quals[0]!.toLowerCase())) {
    const [cut, ...extraQuals] = quals;
    const trailer = [...extraQuals, ...cooking].map(toTitleCase).join(", ");
    return `${main} ${toTitleCase(cut!)}${trailer ? `, ${trailer}` : ""}`;
  }

  // "Butter, Salted" → "Salted Butter"
  if (quals.length === 1 && cooking.length === 0) return `${toTitleCase(quals[0]!)} ${main}`;

  // "Rice, White, Cooked" → "White Rice, Cooked"
  if (quals.length === 1 && cooking.length > 0)
    return `${toTitleCase(quals[0]!)} ${main}, ${cooking.map(toTitleCase).join(", ")}`;

  // "Beef, Ground, Extra Lean, Raw" → "Ground Beef, Extra Lean, Raw"
  const [firstQual, ...remainingQuals] = quals as [string, ...string[]];

  // If the qualifier is a compound phrase starting with a cooking verb (e.g. "Fried with Noodles"),
  // keep main first to avoid "Fried with Noodles Rice" → "Rice, Fried with Noodles"
  const isCompoundCookingPhrase = /^(fried|boiled|baked|grilled|roasted|steamed|cooked|stewed)\s+\w/i.test(firstQual);
  if (isCompoundCookingPhrase) {
    const trailer = [...remainingQuals, ...cooking].map(toTitleCase).join(", ");
    return `${main}, ${toTitleCase(firstQual)}${trailer ? `, ${trailer}` : ""}`;
  }

  const trailer = [...remainingQuals, ...cooking].map(toTitleCase).join(", ");
  return `${toTitleCase(firstQual)} ${main}${trailer ? `, ${trailer}` : ""}`;
}

// ─── Phase 4: Category correction ────────────────────────────────────────────

const VALID_TYPES = new Set([
  "Protein", "Vegetable", "Fruit", "Grain",
  "Dairy", "Fat & Oil", "Spice & Herb", "Condiment", "Beverage",
]);

function fixCategory(name: string, type: string): string {
  const n = name.toLowerCase();

  if (/\b(coffee|tea|juice|soda|cola|water|beverage|drink|wine|beer|ale|lager|spirit|liquor|whiskey|vodka|rum|gin|lemonade|smoothie|eggnog|cider|kombucha)\b/.test(n))
    return "Beverage";

  if (/\b(ketchup|mustard|mayonnaise|mayo|dressing|vinegar|relish|chutney|salsa|hot sauce|soy sauce|fish sauce|oyster sauce|teriyaki|worcestershire|aioli|tahini|sriracha)\b/.test(n))
    return "Condiment";

  if (/\boil\b/.test(n) && !/\bfish\b/.test(n))
    return "Fat & Oil";

  if (/\b(salt|pepper|cinnamon|cumin|turmeric|paprika|oregano|basil|thyme|rosemary|garlic powder|onion powder|chili|cayenne|cardamom|ginger|nutmeg|clove|bay leaf|herb|spice|seasoning|saffron|sumac|curry powder|allspice|anise|fennel seed|dill|parsley|cilantro|mint|sage|marjoram)\b/.test(n))
    return "Spice & Herb";

  // USDA groups eggs under "Dairy and Egg Products", so the raw source type
  // for plain eggs/egg preparations is (wrongly) "Dairy" - override to Protein.
  if (/\begg/.test(n) && !/eggplant/.test(n) && type === "Dairy")
    return "Protein";

  // Same USDA-inherited bug affects butter: real dairy butter (ghee, salted/
  // unsalted/whipped butter) belongs in Fat & Oil (matching every other fat
  // source in this dataset), and plant-based "butters" (peanut, almond) are
  // definitely not Dairy either.
  if (/\bbutter/.test(n) && !/buttermilk|butterfish|butterscotch|butternut|butterhead|butterbur/.test(n) && type === "Dairy")
    return "Fat & Oil";

  return VALID_TYPES.has(type) ? type : "Protein";
}

// ─── Main ─────────────────────────────────────────────────────────────────────

const INPUT   = path.resolve("data", "ingredients.json");
const OUTPUT  = path.resolve("data", "ingredients_clean.json");
const DROPPED = path.resolve("data", "ingredients_dropped.json");

const raw: Ingredient[] = JSON.parse(fs.readFileSync(INPUT, "utf-8"));

const kept: Ingredient[] = [];
const dropped: (Ingredient & { drop_reason: string })[] = [];
const seenNames = new Map<string, number>(); // cleanedName → index in kept[]

for (const item of raw) {
  // Phase 1: hard drop
  const reason = dropReason(item.name);
  if (reason) { dropped.push({ ...item, drop_reason: reason }); continue; }

  // Phase 2 + 3: clean name
  const cleanName = invertName(stripNoise(item.name));

  // Phase 4: fix category
  const cleanType = fixCategory(cleanName, item.ingredient_type);

  // Phase 5: dedup (keep entry with more complete nutrition data)
  const key = cleanName.toLowerCase().trim();
  if (seenNames.has(key)) {
    const idx = seenNames.get(key)!;
    if (item.protein_per_100g > kept[idx]!.protein_per_100g) {
      dropped.push({ ...kept[idx]!, drop_reason: "duplicate (replaced by better data)" });
      kept[idx] = { ...item, name: cleanName, ingredient_type: cleanType };
    } else {
      dropped.push({ ...item, drop_reason: "duplicate" });
    }
    continue;
  }

  seenNames.set(key, kept.length);
  kept.push({ ...item, name: cleanName, ingredient_type: cleanType });
}

fs.writeFileSync(OUTPUT,  JSON.stringify(kept,    null, 2));
fs.writeFileSync(DROPPED, JSON.stringify(dropped, null, 2));

// ─── Stats ────────────────────────────────────────────────────────────────────

const byType: Record<string, number> = {};
for (const item of kept) byType[item.ingredient_type] = (byType[item.ingredient_type] ?? 0) + 1;

const dropReasons: Record<string, number> = {};
for (const item of dropped) dropReasons[item.drop_reason] = (dropReasons[item.drop_reason] ?? 0) + 1;

console.log("\n✅  Done!");
console.log(`\n   Input:   ${raw.length}`);
console.log(`   Kept:    ${kept.length}`);
console.log(`   Dropped: ${dropped.length}`);
console.log(`\n   Kept by type:`);
for (const [t, c] of Object.entries(byType).sort((a, b) => b[1] - a[1]))
  console.log(`     ${t.padEnd(16)} ${c}`);
console.log(`\n   Dropped by reason:`);
for (const [r, c] of Object.entries(dropReasons).sort((a, b) => b[1] - a[1]))
  console.log(`     ${r.padEnd(40)} ${c}`);
console.log(`\n   Saved  → data/ingredients_clean.json`);
console.log(`   Review → data/ingredients_dropped.json`);
