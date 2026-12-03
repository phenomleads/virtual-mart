// Phase 2 design Properties 1 and 2: coupon pricing and the fee split.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { toCatalog, type Product } from "./catalog";
import { cartTotals, shareFee, unitPriceCents } from "./pricing";
import { TEST_PRODUCTS } from "./test-catalog";

const [first] = TEST_PRODUCTS;
const product = (priceCents: number, couponCents: number): Product => {
  if (!first) throw new Error("empty test catalog");
  return { ...first, priceCents, couponCents };
};

describe("pricing", () => {
  it("Property 1: a coupon lowers the price by its amount and never below 0", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100_000 }), fc.integer({ min: 0, max: 200_000 }), (price, coupon) => {
        const after = unitPriceCents(product(price, coupon));
        expect(after).toBe(Math.max(0, price - coupon));
        expect(after).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it("cart totals: total = subtotal - savings, all whole cents", () => {
    const catalog = toCatalog(TEST_PRODUCTS);
    fc.assert(
      fc.property(fc.array(fc.record({ productId: fc.constantFrom(...TEST_PRODUCTS.map((p) => p.id)), quantity: fc.integer({ min: 1, max: 20 }) }), { maxLength: 6 }), (cart) => {
        const t = cartTotals(cart, catalog);
        expect(t.totalCents).toBe(t.subtotalCents - t.savingsCents);
        expect(Number.isSafeInteger(t.totalCents) && t.savingsCents >= 0 && t.totalCents >= 0).toBe(true);
      }),
    );
    expect(cartTotals([{ productId: "tomato-roma", quantity: 2 }], catalog)).toEqual({ itemCount: 2, subtotalCents: 698, savingsCents: 100, totalCents: 598 });
  });

  it("Property 2: fee shares are whole cents, differ by at most 1 and add up exactly", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100_000 }), fc.integer({ min: 1, max: 10 }), (fee, members) => {
        const shares = shareFee(fee, members);
        expect(shares).toHaveLength(members);
        expect(shares.reduce((a, b) => a + b, 0)).toBe(fee);
        expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
      }),
    );
    expect(shareFee(1000, 3)).toEqual([334, 333, 333]);
  });
});
