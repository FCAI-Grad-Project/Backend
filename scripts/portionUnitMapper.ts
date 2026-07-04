/**
 * Maps raw USDA FNDDS portion descriptions (e.g. "1 cup, diced",
 * "1 Nabisco Chips Ahoy!", "Guideline amount per fl oz of beverage") onto
 * Fitbite's canonical portion unit vocabulary, dropping noise/brand entries
 * and producing a clean display label alongside the canonical unit.
 *
 * Keep PortionUnit in sync with PORTION_UNITS in src/utils/nutrition.ts.
 */

export type PortionUnit = "ml" | "l" | "cup" | "tbsp" | "tsp" | "pcs" | "fl_oz";

export interface MappedPortion {
  unit: PortionUnit;
  label: string;
  gram_weight: number;
}

// Truncated/instructional/no-op entries — drop outright.
const NOISE_PATTERNS: RegExp[] = [
  /^guideline amount\b/i,
  /^quantity not specified$/i,
  /^topping\b/i,
  /^skin from\b/i,
  /^juice of\b/i,
  /\byields?\b/i, // "1 oz yields", "1 tablespoon dry yields 8 fl oz" — instructional/truncated
];

// Brand/restaurant tokens observed in the raw FNDDS data. Substring match,
// case-insensitive — these describe a specific product, not a real unit.
const BRAND_DENYLIST = [
  "keebler", "nabisco", "mcdonald", "subway", "oreo", "kellogg",
  "pepperidge", "hostess", "little debbie", "wendy", "kraft",
  "general mills", "quaker", "hershey", "frito", "lay's",
  "nature valley", "haagen", "ben & jerry", "cheerios", "ritz",
  "triscuit", "pop-tart", "eggo", "jell-o", "cool whip",
  "land o'lakes", "philadelphia", "chick-fil-a", "taco bell",
  "pizza hut", "domino's", "papa john", "kfc", "burger king",
  "dairy queen", "panera", "chipotle", "starbucks", "dunkin",
  "slim jim", "campbell", "heinz", "welch",
  "swanson", "armour", "banquet", "budget gourmet", "lean cuisine",
  "healthy choice", "capri sun", "little hug", "kool-aid",
  "nutri-grain", "stouffer", "marie callender", "hot pockets",
  "digiorno", "tombstone", "ore-ida", "hungry man", "totino",
  "tyson", "perdue", "oscar mayer", "betty crocker", "pillsbury",
  "duncan hines", "sara lee", "entenmann", "tastykake",
  "weight watchers", "smart ones", "big jerk",
];
const POSSESSIVE_BRAND_RE = /\b[A-Z][a-zA-Z]+'s\b/; // catches un-listed brands like "Wendy's"

// Checked in this order so e.g. "1 cup (8 fl oz)" resolves to "cup".
const VOLUME_KEYWORDS: Array<[RegExp, PortionUnit]> = [
  [/\bcups?\b/i, "cup"],
  [/\btablespoons?\b|\btbsps?\b/i, "tbsp"],
  [/\bteaspoons?\b|\btsps?\b/i, "tsp"],
  [/\bfl(?:uid)?\.?\s*oz(?:ounces?)?\b/i, "fl_oz"],
  [/\bmilliliters?\b|\bml\b/i, "ml"],
  [/\bliters?\b/i, "l"],
];

// Weight ounces ("1 oz, cooked", "1 oz, dry, yields") duplicate the universal
// MASS_UNIT_TO_GRAMS.oz conversion — always drop, never map to a portion.
const WEIGHT_OZ_RE = /^\s*[\d./]+\s*oz\b(?!\s*(?:fl|fluid))/i;

function parseLeadingQuantity(desc: string): { quantity: number; rest: string } {
  const m = desc.match(/^(\d+\s*\/\s*\d+|\d+(?:\.\d+)?)\s*(.*)$/);
  if (!m) return { quantity: 1, rest: desc };
  const qtyStr = m[1]!;
  const rest = (m[2] ?? "").trim();
  let quantity: number;
  if (qtyStr.includes("/")) {
    const [n, d] = qtyStr.split("/").map((s) => parseFloat(s.trim()));
    quantity = d ? n! / d : 1;
  } else {
    quantity = parseFloat(qtyStr);
  }
  return { quantity: quantity > 0 ? quantity : 1, rest };
}

function cleanLabel(rest: string, fallback: string): string {
  let label = rest
    .replace(/\([^)]{25,}\)/g, "") // drop long parentheticals, keep short ones like "(2%)"
    .replace(/,\s*NFS$/i, "")
    .replace(/\s{2,}/g, " ")
    .replace(/,\s*$/, "")
    .trim();
  if (!label) label = fallback;
  if (label.length > 40) label = label.slice(0, 37).trimEnd() + "...";
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Maps one raw USDA portionDescription to a canonical portion, or null to drop it. */
export function mapRawPortion(rawUnit: string, rawGramWeight: number): MappedPortion | null {
  const desc = rawUnit.trim();
  if (!desc || rawGramWeight <= 0) return null;
  if (NOISE_PATTERNS.some((re) => re.test(desc))) return null;

  const lower = desc.toLowerCase();
  if (BRAND_DENYLIST.some((b) => lower.includes(b))) return null;
  if (POSSESSIVE_BRAND_RE.test(desc)) return null;

  const { quantity, rest } = parseLeadingQuantity(desc === "each" ? "1 each" : desc);
  const gram_weight = rawGramWeight / quantity; // normalize "1/4 cup" -> per-1-cup weight

  for (const [re, unit] of VOLUME_KEYWORDS) {
    if (re.test(desc)) return { unit, label: cleanLabel(rest, unit), gram_weight };
  }

  if (WEIGHT_OZ_RE.test(desc)) return null;

  return { unit: "pcs", label: cleanLabel(rest, "pcs"), gram_weight };
}

// --- Dedup: exactly one row per (ingredient, canonical unit) ---------------

const PCS_PREFERENCE = ["medium", "each", "piece", "regular"]; // lower index wins
const BARE_FORMS: Partial<Record<PortionUnit, string[]>> = {
  cup: ["cup"],
  tbsp: ["tablespoon", "tbsp"],
  tsp: ["teaspoon", "tsp"],
  fl_oz: ["fl oz", "fluid ounce"],
  ml: ["ml", "milliliter"],
  l: ["l", "liter"],
};

function score(label: string, unit: PortionUnit): number {
  const lower = label.toLowerCase();
  if (unit === "pcs") {
    const idx = PCS_PREFERENCE.indexOf(lower);
    if (idx !== -1) return idx;
  } else if ((BARE_FORMS[unit] ?? []).includes(lower)) {
    return 0;
  }
  return 100 + label.length; // otherwise: shorter/plainer wins, deterministic tie-break
}

/** Groups candidates by canonical unit and keeps exactly one winner per group. */
export function dedupePortions(candidates: MappedPortion[]): MappedPortion[] {
  const groups = new Map<PortionUnit, MappedPortion[]>();
  for (const c of candidates) {
    const arr = groups.get(c.unit);
    if (arr) arr.push(c);
    else groups.set(c.unit, [c]);
  }

  const result: MappedPortion[] = [];
  for (const group of groups.values()) {
    let best = group[0]!;
    let bestScore = score(best.label, best.unit);
    for (let i = 1; i < group.length; i++) {
      const cand = group[i]!;
      const s = score(cand.label, cand.unit);
      if (s < bestScore) {
        best = cand;
        bestScore = s;
      }
    }
    result.push(best);
  }
  return result;
}
