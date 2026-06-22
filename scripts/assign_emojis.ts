/**
 * Assigns an emoji to every ingredient in ingredients_clean.json.
 * Run: bun scripts/assign_emojis.ts
 */

import fs from "fs";
import path from "path";

interface Ingredient {
  name: string;
  ingredient_type: string;
  emoji?: string;
  [key: string]: unknown;
}

// ─── Keyword → emoji map (checked in order, first match wins) ────────────────
// Keys are lowercase substrings to check against the ingredient name.

const KEYWORD_EMOJI: [string, string][] = [
  // ── Fruits ──────────────────────────────────────────────────────────────
  ["apple",          "🍎"],
  ["banana",         "🍌"],
  ["orange",         "🍊"],
  ["grape",          "🍇"],
  ["strawberr",      "🍓"],
  ["blueberr",       "🫐"],
  ["raspberr",       "🍓"],
  ["blackberr",      "🍓"],
  ["watermelon",     "🍉"],
  ["melon",          "🍈"],
  ["pineapple",      "🍍"],
  ["mango",          "🥭"],
  ["peach",          "🍑"],
  ["pear",           "🍐"],
  ["cherry",         "🍒"],
  ["lemon",          "🍋"],
  ["lime",           "🍋"],
  ["avocado",        "🥑"],
  ["coconut",        "🥥"],
  ["kiwi",           "🥝"],
  ["pomegranate",    "🍎"],
  ["fig",            "🍈"],
  ["date",           "🌴"],
  ["apricot",        "🍑"],
  ["plum",           "🍑"],
  ["guava",          "🍈"],
  ["papaya",         "🥭"],
  ["passion fruit",  "🍈"],
  ["jackfruit",      "🍈"],
  ["mulberr",        "🍓"],
  ["cranberr",       "🍓"],
  ["grapefruit",     "🍊"],
  ["mandarin",       "🍊"],
  ["tangerine",      "🍊"],
  ["clementine",     "🍊"],
  ["nectarine",      "🍑"],
  ["persimmon",      "🍊"],
  ["quince",         "🍈"],
  ["lychee",         "🍈"],
  ["longan",         "🍈"],
  ["dragon fruit",   "🍈"],
  ["starfruit",      "🌟"],
  ["tamarind",       "🌿"],

  // ── Vegetables ───────────────────────────────────────────────────────────
  ["tomato",         "🍅"],
  ["carrot",         "🥕"],
  ["broccoli",       "🥦"],
  ["cauliflower",    "🥦"],
  ["cabbage",        "🥬"],
  ["lettuce",        "🥬"],
  ["spinach",        "🥬"],
  ["kale",           "🥬"],
  ["arugula",        "🥬"],
  ["watercress",     "🥬"],
  ["chard",          "🥬"],
  ["collard",        "🥬"],
  ["molokhia",       "🥬"],
  ["cucumber",       "🥒"],
  ["zucchini",       "🥒"],
  ["courgette",      "🥒"],
  ["eggplant",       "🍆"],
  ["aubergine",      "🍆"],
  ["corn",           "🌽"],
  ["maize",          "🌽"],
  ["bell pepper",    "🫑"],
  ["capsicum",       "🫑"],
  ["chili pepper",   "🌶️"],
  ["jalapeño",       "🌶️"],
  ["pepper",         "🌶️"],
  ["onion",          "🧅"],
  ["shallot",        "🧅"],
  ["leek",           "🧅"],
  ["garlic",         "🧄"],
  ["potato",         "🥔"],
  ["sweet potato",   "🍠"],
  ["yam",            "🍠"],
  ["mushroom",       "🍄"],
  ["asparagus",      "🥦"],
  ["celery",         "🥬"],
  ["beet",           "🍠"],
  ["turnip",         "🥕"],
  ["radish",         "🥕"],
  ["parsnip",        "🥕"],
  ["artichoke",      "🥦"],
  ["pumpkin",        "🎃"],
  ["squash",         "🎃"],
  ["okra",           "🥦"],
  ["bamboo",         "🥬"],
  ["bok choy",       "🥬"],
  ["brussels",       "🥦"],
  ["fennel",         "🌿"],
  ["ginger",         "🌿"],
  ["turmeric",       "🌿"],

  // ── Proteins — Poultry ───────────────────────────────────────────────────
  ["chicken",        "🍗"],
  ["turkey",         "🦃"],
  ["duck",           "🦆"],
  ["quail",          "🐦"],

  // ── Proteins — Red Meat ──────────────────────────────────────────────────
  ["beef",           "🥩"],
  ["steak",          "🥩"],
  ["lamb",           "🥩"],
  ["veal",           "🥩"],
  ["pork",           "🥩"],
  ["bacon",          "🥓"],
  ["ham",            "🥓"],
  ["sausage",        "🌭"],
  ["hot dog",        "🌭"],
  ["bologna",        "🥩"],
  ["salami",         "🥩"],
  ["pepperoni",      "🍕"],
  ["bison",          "🥩"],
  ["venison",        "🥩"],
  ["rabbit",         "🥩"],
  ["goat",           "🥩"],
  ["liver",          "🫀"],
  ["kidney",         "🫀"],

  // ── Proteins — Seafood ───────────────────────────────────────────────────
  ["salmon",         "🐟"],
  ["tuna",           "🐟"],
  ["tilapia",        "🐟"],
  ["cod",            "🐟"],
  ["halibut",        "🐟"],
  ["trout",          "🐟"],
  ["bass",           "🐟"],
  ["anchovy",        "🐟"],
  ["sardine",        "🐟"],
  ["herring",        "🐟"],
  ["mackerel",       "🐟"],
  ["catfish",        "🐟"],
  ["snapper",        "🐟"],
  ["sole",           "🐟"],
  ["fish",           "🐟"],
  ["shrimp",         "🍤"],
  ["prawn",          "🍤"],
  ["lobster",        "🦞"],
  ["crab",           "🦀"],
  ["clam",           "🦪"],
  ["oyster",         "🦪"],
  ["mussel",         "🦪"],
  ["scallop",        "🦪"],
  ["squid",          "🦑"],
  ["octopus",        "🐙"],

  // ── Proteins — Eggs ──────────────────────────────────────────────────────
  ["egg",            "🥚"],

  // ── Proteins — Plant ─────────────────────────────────────────────────────
  ["tofu",           "🫘"],
  ["tempeh",         "🫘"],
  ["lentil",         "🫘"],
  ["chickpea",       "🫘"],
  ["fava",           "🫘"],
  ["ful ",           "🫘"],
  ["kidney bean",    "🫘"],
  ["black bean",     "🫘"],
  ["soybean",        "🫘"],
  ["edamame",        "🫘"],
  ["pea",            "🫛"],
  ["bean",           "🫘"],

  // ── Dairy ────────────────────────────────────────────────────────────────
  ["milk",           "🥛"],
  ["cheese",         "🧀"],
  ["butter",         "🧈"],
  ["ghee",           "🧈"],
  ["yogurt",         "🥛"],
  ["yoghurt",        "🥛"],
  ["cream",          "🥛"],
  ["ice cream",      "🍦"],
  ["gelato",         "🍦"],
  ["whey",           "🥛"],
  ["kefir",          "🥛"],
  ["buttermilk",     "🥛"],
  ["custard",        "🍮"],

  // ── Grains ───────────────────────────────────────────────────────────────
  ["rice",           "🍚"],
  ["bread",          "🍞"],
  ["toast",          "🍞"],
  ["baguette",       "🥖"],
  ["pita",           "🫓"],
  ["tortilla",       "🫓"],
  ["flatbread",      "🫓"],
  ["naan",           "🫓"],
  ["chapati",        "🫓"],
  ["roti",           "🫓"],
  ["croissant",      "🥐"],
  ["bagel",          "🥯"],
  ["muffin",         "🧁"],
  ["pancake",        "🥞"],
  ["waffle",         "🧇"],
  ["pasta",          "🍝"],
  ["noodle",         "🍜"],
  ["spaghetti",      "🍝"],
  ["macaroni",       "🍝"],
  ["lasagna",        "🍝"],
  ["oat",            "🥣"],
  ["granola",        "🥣"],
  ["cereal",         "🥣"],
  ["flour",          "🌾"],
  ["wheat",          "🌾"],
  ["barley",         "🌾"],
  ["quinoa",         "🌾"],
  ["corn flour",     "🌾"],
  ["cornmeal",       "🌾"],
  ["cracker",        "🫓"],
  ["pretzel",        "🥨"],
  ["cookie",         "🍪"],
  ["cake",           "🎂"],
  ["pie",            "🥧"],
  ["pizza",          "🍕"],
  ["hamburger",      "🍔"],
  ["burger",         "🍔"],
  ["sandwich",       "🥪"],
  ["wrap",           "🌯"],
  ["taco",           "🌮"],
  ["burrito",        "🌯"],
  ["dumpling",       "🥟"],
  ["sushi",          "🍱"],
  ["roll",           "🍞"],

  // ── Nuts & Seeds ─────────────────────────────────────────────────────────
  ["almond",         "🥜"],
  ["walnut",         "🥜"],
  ["cashew",         "🥜"],
  ["peanut",         "🥜"],
  ["pistachio",      "🥜"],
  ["pecan",          "🥜"],
  ["hazelnut",       "🥜"],
  ["macadamia",      "🥜"],
  ["pine nut",       "🥜"],
  ["chestnut",       "🌰"],
  ["nut butter",     "🥜"],
  ["almond butter",  "🥜"],
  ["peanut butter",  "🥜"],
  ["cashew butter",  "🥜"],
  ["sunflower butter","🥜"],
  ["almond milk",    "🥛"],
  ["oat milk",       "🥛"],
  ["soy milk",       "🥛"],
  ["coconut milk",   "🥥"],
  ["coconut water",  "🥥"],
  ["tahini",         "🫙"],
  ["sesame",         "🌿"],
  ["sunflower seed", "🌻"],
  ["pumpkin seed",   "🎃"],
  ["flaxseed",       "🌿"],
  ["chia",           "🌿"],
  ["hemp seed",      "🌿"],

  // ── Fats & Oils ──────────────────────────────────────────────────────────
  ["olive oil",      "🫒"],
  ["olive",          "🫒"],
  ["oil",            "🫗"],
  ["lard",           "🧈"],
  ["margarine",      "🧈"],
  ["shortening",     "🧈"],

  // ── Condiments & Sauces ──────────────────────────────────────────────────
  ["ketchup",        "🍅"],
  ["mustard",        "🫙"],
  ["mayonnaise",     "🫙"],
  ["mayo",           "🫙"],
  ["hot sauce",      "🌶️"],
  ["soy sauce",      "🫙"],
  ["vinegar",        "🫙"],
  ["salsa",          "🍅"],
  ["hummus",         "🫙"],
  ["jam",            "🍓"],
  ["jelly",          "🍓"],
  ["honey",          "🍯"],
  ["syrup",          "🍯"],
  ["sauce",          "🫙"],
  ["dressing",       "🫙"],

  // ── Beverages ────────────────────────────────────────────────────────────
  ["coffee",         "☕"],
  ["espresso",       "☕"],
  ["tea",            "🍵"],
  ["juice",          "🧃"],
  ["smoothie",       "🥤"],
  ["soda",           "🥤"],
  ["cola",           "🥤"],
  ["water",          "💧"],
  ["lemonade",       "🍋"],
  ["wine",           "🍷"],
  ["beer",           "🍺"],
  ["ale",            "🍺"],
  ["lager",          "🍺"],
  ["whiskey",        "🥃"],
  ["vodka",          "🥃"],
  ["rum",            "🥃"],
  ["gin",            "🥃"],
  ["cocktail",       "🍹"],
  ["eggnog",         "🥛"],
  ["kombucha",       "🍵"],
  ["cider",          "🍺"],
  ["milkshake",      "🥤"],

  // ── Spices & Herbs ───────────────────────────────────────────────────────
  ["salt",           "🧂"],
  ["black pepper",   "🌶️"],
  ["chili",          "🌶️"],
  ["cayenne",        "🌶️"],
  ["paprika",        "🌶️"],
  ["cinnamon",       "🌿"],
  ["cumin",          "🌿"],
  ["coriander",      "🌿"],
  ["cilantro",       "🌿"],
  ["basil",          "🌿"],
  ["oregano",        "🌿"],
  ["thyme",          "🌿"],
  ["rosemary",       "🌿"],
  ["mint",           "🌿"],
  ["parsley",        "🌿"],
  ["dill",           "🌿"],
  ["sage",           "🌿"],
  ["bay leaf",       "🌿"],
  ["cardamom",       "🌿"],
  ["nutmeg",         "🌿"],
  ["clove",          "🌿"],
  ["allspice",       "🌿"],
  ["saffron",        "🌿"],
  ["sumac",          "🌿"],
  ["turmeric",       "🌿"],
  ["curry",          "🌿"],
  ["herb",           "🌿"],
  ["spice",          "🌿"],
  ["seasoning",      "🌿"],
  ["vanilla",        "🌿"],

  // ── Sweets & Snacks ──────────────────────────────────────────────────────
  ["chocolate",      "🍫"],
  ["candy",          "🍬"],
  ["sugar",          "🍬"],
  ["caramel",        "🍮"],
  ["marshmallow",    "🍬"],
  ["popcorn",        "🍿"],
  ["chips",          "🥔"],
  ["pretzel",        "🥨"],

  // ── Prepared Dishes (common) ─────────────────────────────────────────────
  ["koshary",        "🍲"],
  ["koshari",        "🍲"],
  ["ful",            "🫘"],
  ["foul",           "🫘"],
  ["falafel",        "🧆"],
  ["shawarma",       "🌯"],
  ["kebab",          "🍢"],
  ["kofta",          "🍢"],
  ["molokhia",       "🥬"],
  ["feteer",         "🥧"],
  ["konafa",         "🍮"],
  ["baklava",        "🍮"],
  ["salad",          "🥗"],
  ["soup",           "🍲"],
  ["stew",           "🍲"],
  ["curry",          "🍛"],
  ["rice dish",      "🍛"],
  ["fried rice",     "🍛"],
];

// ─── Category fallback emojis ────────────────────────────────────────────────

const CATEGORY_EMOJI: Record<string, string> = {
  "Protein":     "🥩",
  "Vegetable":   "🥦",
  "Fruit":       "🍎",
  "Grain":       "🌾",
  "Dairy":       "🥛",
  "Fat & Oil":   "🫗",
  "Spice & Herb":"🌿",
  "Condiment":   "🫙",
  "Beverage":    "🥤",
};

// Sort longest keyword first so "almond butter" beats "butter", "ice cream" beats "cream", etc.
const SORTED_KEYWORDS = [...KEYWORD_EMOJI].sort((a, b) => b[0].length - a[0].length);

function assignEmoji(name: string, type: string): string {
  const lower = name.toLowerCase();
  for (const [keyword, emoji] of SORTED_KEYWORDS) {
    if (lower.includes(keyword)) return emoji;
  }
  return CATEGORY_EMOJI[type] ?? "🍽️";
}

// ─── Main ─────────────────────────────────────────────────────────────────────

const FILE = path.resolve("data", "ingredients_clean.json");
const ingredients: Ingredient[] = JSON.parse(fs.readFileSync(FILE, "utf-8"));

let assigned = 0;
for (const item of ingredients) {
  item.emoji = assignEmoji(item.name, item.ingredient_type);
  assigned++;
}

fs.writeFileSync(FILE, JSON.stringify(ingredients, null, 2));

// Stats
const emojiCounts: Record<string, number> = {};
for (const item of ingredients)
  emojiCounts[item.emoji!] = (emojiCounts[item.emoji!] ?? 0) + 1;

const unique = Object.keys(emojiCounts).length;
console.log(`\n✅  Assigned emojis to ${assigned} ingredients (${unique} distinct emojis)`);
console.log(`   Saved → data/ingredients_clean.json`);

// Show a sample
console.log("\n   Sample:");
for (const item of ingredients.slice(0, 12))
  console.log(`   ${item.emoji}  ${item.name}`);
