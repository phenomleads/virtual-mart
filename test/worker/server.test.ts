import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { ALLERGENS } from "../../src/shared/catalog";
import { loadProducts } from "../../src/server/catalog-repo";
import { LOCK_WINDOW_MS, MAX_FAILED_LOGINS, MAX_USERNAMES } from "../../src/server/registry";

describe("catalog in D1 (Requirement 9.1)", () => {
  it("has exactly 10 valid products covering every tracked allergen", async () => {
    const products = await loadProducts(env.DB);
    expect(products).toHaveLength(10);
    const covered = new Set(products.flatMap((p) => p.allergens));
    expect([...covered].toSorted()).toEqual([...ALLERGENS].toSorted());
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
