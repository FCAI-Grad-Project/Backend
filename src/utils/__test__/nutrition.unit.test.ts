import { describe, it, expect } from "bun:test";
import { resolveGrams, macrosForGrams } from "../nutrition";

describe("resolveGrams", () => {
  it("converts universal mass units by a fixed factor (no portion needed)", () => {
    expect(resolveGrams(150, "g", { portions: [] })).toBe(150);
    expect(resolveGrams(2, "kg", { portions: [] })).toBe(2000);
    expect(resolveGrams(1, "oz", { portions: [] })).toBeCloseTo(28.3495);
    expect(resolveGrams(1, "lb", { portions: [] })).toBeCloseTo(453.592);
  });

  it("uses a matching portion's gram_weight for count units", () => {
    const apple = {
      portions: [
        { unit: "pcs", gram_weight: 182 },
        { unit: "cup", gram_weight: 125 },
      ],
    };
    expect(resolveGrams(2, "pcs", apple)).toBe(364);
    expect(resolveGrams(1, "cup", apple)).toBe(125);
  });

  it("treats volume portions like any other portion (density baked in)", () => {
    const oil = { portions: [{ unit: "ml", gram_weight: 0.92 }] };
    expect(resolveGrams(100, "ml", oil)).toBeCloseTo(92);
  });

  it("throws for a unit that is neither a mass unit nor a defined portion", () => {
    expect(() => resolveGrams(1, "cup", { portions: [] })).toThrow(
      /no "cup" portion/i,
    );
    expect(() => resolveGrams(1, "pcs", { portions: null })).toThrow();
  });

  it("matches units case-insensitively and trims whitespace", () => {
    const apple = { portions: [{ unit: "cup", gram_weight: 125 }] };
    expect(resolveGrams(1, " Cup ", apple)).toBe(125);
    expect(resolveGrams(1, "CUP", apple)).toBe(125);
    expect(resolveGrams(1, " KG ", { portions: [] })).toBe(1000);
  });

  it("throws for ml/l when no matching portion exists (no more density=1 fallback)", () => {
    expect(() => resolveGrams(100, "ml", { portions: [] })).toThrow(
      /no "ml" portion/i,
    );
    expect(() => resolveGrams(1, "l", { portions: null })).toThrow(
      /no "l" portion/i,
    );
  });
});

describe("macrosForGrams", () => {
  const chicken = {
    calories_per_100g: 165,
    protein_per_100g: 31,
    carbs_per_100g: 0,
    fat_per_100g: 3.6,
  };

  it("scales macros linearly from the per-100g values", () => {
    const m = macrosForGrams(chicken, 200);
    expect(m.calories).toBeCloseTo(330);
    expect(m.protein).toBeCloseTo(62);
    expect(m.carbs).toBeCloseTo(0);
    expect(m.fat).toBeCloseTo(7.2);
  });

  it("returns zeros for zero grams", () => {
    const m = macrosForGrams(chicken, 0);
    expect(m).toEqual({ calories: 0, protein: 0, carbs: 0, fat: 0 });
  });
});
