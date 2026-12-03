import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { ALLERGENS } from "../../src/shared/catalog";
import { loadProducts } from "../../src/server/catalog-repo";
import { LOCK_WINDOW_MS, MAX_FAILED_LOGINS, MAX_USERNAMES } from "../../src/server/registry";

describe("catalog in D1 (Requirement 9.1, Phase 3 Requirement 11)", () => {
  it("has 30 valid products with Health Canada allergen names, card fields and 12 coupons", async () => {
    const products = await loadProducts(env.DB, "2026-11-07");
    expect(products).toHaveLength(30);
    for (const p of products) for (const a of p.allergens) expect(ALLERGENS).toContain(a);
    for (const p of products) expect(p.shortName && p.category && p.sizeText && p.image).toBeTruthy();
    expect(products.filter((p) => p.couponCents > 0)).toHaveLength(12);
    // Migration 0007: every coupon ends in April 2027, so all 12 are still active on April 1 and none in May.
    const april = await loadProducts(env.DB, "2027-04-01");
    expect(april.filter((p) => p.couponCents > 0)).toHaveLength(12);
    const expired = await loadProducts(env.DB, "2027-05-01");
    expect(expired.filter((p) => p.couponCents > 0)).toHaveLength(0);
    for (const p of products) expect(Number.isInteger(p.priceCents) && p.priceCents > 0).toBe(true);
  });

  it("links every product to a Canadian Nutrient File entry with energy and sodium (Requirement 9.2)", async () => {
    const products = await loadProducts(env.DB);
    const missing = products.filter((p) => !p.nutrition || !/^\d+$/.test(p.nutrition.cnfFoodCode) || !(Number(p.nutrition.energyKcal) > 0) || p.nutrition.sodiumMg === null);
    expect(missing.map((p) => p.id)).toEqual([]);
  });
});

describe("Registry (Requirement 1.2, 1.9)", () => {
  it("locks an IP after 10 wrong passwords for 15 minutes", async () => {
    const registry = env.Registry.getByName("lock-test");
    const t0 = 1_000_000;
    for (let i = 1; i < MAX_FAILED_LOGINS; i++) expect(await registry.signIn("margaret1", "1.2.3.4", false, t0 + i)).toEqual({ ok: false, reason: "wrong_password" });
    expect(await registry.signIn("margaret1", "1.2.3.4", false, t0 + 100)).toEqual({ ok: false, reason: "locked" });
    // Even the right password is refused while locked, but another IP is not affected.
    expect(await registry.signIn("margaret1", "1.2.3.4", true, t0 + 200)).toEqual({ ok: false, reason: "locked" });
    expect(await registry.signIn("margaret1", "5.6.7.8", true, t0 + 200)).toMatchObject({ ok: true });
    expect(await registry.signIn("margaret1", "1.2.3.4", true, t0 + 100 + LOCK_WINDOW_MS + 1)).toMatchObject({ ok: true });
  });

  it("refuses an 11th username but keeps letting existing ones in", async () => {
    const registry = env.Registry.getByName("full-test");
    for (let i = 0; i < MAX_USERNAMES; i++) expect(await registry.signIn(`shopper${i}x`, "ip", true, i)).toEqual({ ok: true, isNew: true });
    expect(await registry.signIn("latecomer", "ip", true, 100)).toEqual({ ok: false, reason: "store_full" });
    expect(await registry.signIn("shopper3x", "ip", true, 101)).toEqual({ ok: true, isNew: false });
  });
});
