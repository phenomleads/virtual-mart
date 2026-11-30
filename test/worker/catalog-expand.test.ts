import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { loadProducts } from "../../src/server/catalog-repo";
import { ALLERGENS } from "../../src/shared/catalog";

const EXPECTED_CATEGORIES = [
  "Bakery",
  "Dairy",
  "Dairy alternatives",
  "Dairy and eggs",
  "Frozen",
  "Meat and fish",
  "Pantry",
  "Produce",
  "Snacks",
];

const ORIGINAL_TEN: Record<string, { category: string; priceCents: number; couponCents: number }> = {
  "tomato-roma": { category: "Produce", priceCents: 349, couponCents: 50 },
  "tomato-cherry": { category: "Produce", priceCents: 499, couponCents: 0 },
  "milk-2": { category: "Dairy", priceCents: 649, couponCents: 75 },
  "cheddar-old": { category: "Dairy", priceCents: 799, couponCents: 0 },
  "eggs-large": { category: "Dairy and eggs", priceCents: 429, couponCents: 30 },
  "bread-whole-wheat": { category: "Bakery", priceCents: 379, couponCents: 50 },
  "peanut-butter": { category: "Pantry", priceCents: 599, couponCents: 0 },
  "granola-honey-almond": { category: "Pantry", priceCents: 599, couponCents: 100 },
  "tofu-firm": { category: "Produce", priceCents: 329, couponCents: 0 },
  "rice-beverage": { category: "Dairy alternatives", priceCents: 449, couponCents: 50 },
};

describe("catalog expansion (Phase 3 F3, Requirements 11.1-11.8)", () => {
  it("loads 30 products, 12 coupons, all 9 categories, all 12 Health Canada priority allergens, and CNF nutrition on every row", async () => {
    const products = await loadProducts(env.DB, "2026-11-21");
    expect(products).toHaveLength(30);
    expect(products.filter((p) => p.couponCents > 0)).toHaveLength(12);

    const categories = [...new Set(products.map((p) => p.category))].toSorted();
    expect(categories).toEqual(EXPECTED_CATEGORIES);

    const presentAllergens = new Set(products.flatMap((p) => p.allergens));
    for (const allergen of ALLERGENS) {
      expect(presentAllergens.has(allergen)).toBe(true);
    }

    for (const p of products) {
      expect(p.image).toBe(`${p.id}.jpg`);
      expect(p.nutrition).not.toBeNull();
      expect(Number(p.nutrition?.energyKcal)).toBeGreaterThan(0);
      expect(p.nutrition?.sodiumMg).not.toBeNull();
    }
  });

  it("keeps the 10 existing products and their 6 coupons unchanged, with 2% Milk and Old Cheddar Cheese in Dairy", async () => {
    const products = await loadProducts(env.DB, "2026-11-21");
    const byId = new Map(products.map((p) => [p.id, p]));

    for (const [id, expected] of Object.entries(ORIGINAL_TEN)) {
      const actual = byId.get(id);
      expect(actual).toMatchObject(expected);
    }
  });
});
