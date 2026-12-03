import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { applyCartChange, cartTotalCents, MAX_QUANTITY, type Cart, type CartChange } from "./cart";
import { TEST_CATALOG, TEST_PRODUCTS } from "./test-catalog";

const ids = TEST_PRODUCTS.map((p) => p.id);
export const changeArb: fc.Arbitrary<CartChange> = fc.record({
  action: fc.constantFrom("add", "remove", "set_quantity"),
  productId: fc.oneof(fc.constantFrom(...ids), fc.constant("not-a-product")),
  quantity: fc.integer({ min: -2, max: 25 }),
});

function run(changes: CartChange[]): Cart {
  return changes.reduce<Cart>((cart, c) => {
    const r = applyCartChange(cart, c, TEST_CATALOG);
    return r.ok ? r.cart : cart;
  }, []);
}

describe("Cart_Reducer examples", () => {
  it("merges the same product into one line", () => {
    expect(run([{ action: "add", productId: "tomato-roma", quantity: 2 }, { action: "add", productId: "tomato-roma", quantity: 3 }])).toEqual([{ productId: "tomato-roma", quantity: 5 }]);
  });
  it("refuses a line above 20", () => {
    const cart = run([{ action: "add", productId: "milk-2", quantity: 20 }]);
    expect(applyCartChange(cart, { action: "add", productId: "milk-2", quantity: 1 }, TEST_CATALOG)).toEqual({ ok: false, reason: "over_limit" });
  });
  it("refuses unknown products", () => {
    expect(applyCartChange([], { action: "add", productId: "caviar", quantity: 1 }, TEST_CATALOG)).toEqual({ ok: false, reason: "unknown_product" });
  });
  it("totals in whole cents", () => {
    expect(cartTotalCents(run([{ action: "add", productId: "tomato-roma", quantity: 2 }, { action: "add", productId: "milk-2", quantity: 1 }]), TEST_CATALOG)).toBe((349 - 50) * 2 + 649); // Roma has a 50-cent coupon
  });
});

describe("Property 2: cart invariant (Requirements 8.11, 8.12)", () => {
  it("after any sequence of changes: one line per product, 1-20 each, catalog products only, total is an integer", () => {
    fc.assert(
      fc.property(fc.array(changeArb, { maxLength: 40 }), (changes) => {
        const cart = run(changes);
        const seen = new Set(cart.map((l) => l.productId));
        return (
          seen.size === cart.length &&
          cart.every((l) => TEST_CATALOG.has(l.productId) && Number.isInteger(l.quantity) && l.quantity >= 1 && l.quantity <= MAX_QUANTITY) &&
          Number.isSafeInteger(cartTotalCents(cart, TEST_CATALOG))
        );
      }),
      { numRuns: 1000 },
    );
  });
});
