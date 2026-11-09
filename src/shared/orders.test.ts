// Phase 2 design Property 5: the order total is the coupon cart total plus the delivery share.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DELIVERY_FEE_CENTS, isOrderRequest, memberShare, orderTotals } from "./orders";
import { cartTotals } from "./pricing";
import { TEST_CATALOG, TEST_PRODUCTS } from "./test-catalog";

describe("orders", () => {
  it("Property 5: order total = cart total + delivery share + 13% HST, for any cart and group size", () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ productId: fc.constantFrom(...TEST_PRODUCTS.map((p) => p.id)), quantity: fc.integer({ min: 1, max: 20 }) }), { maxLength: 6 }),
        fc.integer({ min: 1, max: 10 }),
        (cart, members) => {
          const shares = Array.from({ length: members }, (_, i) => memberShare(i, members));
          expect(shares.reduce((a, b) => a + b, 0)).toBe(DELIVERY_FEE_CENTS);
          for (const share of shares) {
            const base = cartTotals(cart, TEST_CATALOG).totalCents + share;
            expect(orderTotals(cart, TEST_CATALOG, share).totalCents).toBe(base + Math.round((base * 13) / 100));
          }
        },
      ),
    );
  });

  it("recognizes spoken order requests", () => {
    for (const s of ["I'd like to check out", "place my order please", "checkout", "I'm done shopping"]) expect(isOrderRequest(s)).toBe(true);
    for (const s of ["do you have tomatoes", "what's in my cart", "order of tomatoes"]) expect(isOrderRequest(s)).toBe(false);
  });
});
