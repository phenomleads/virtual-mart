// Pricing (phase 2 Requirement 6, 7): the only place that works out what a shopper pays. Pure, whole cents.
// Coupons are already filtered by date when the catalog is loaded (Product.couponCents is 0 when expired),
// so these functions never look at the clock.
import type { Cart } from "./cart";
import type { Catalog, Product } from "./catalog";

/** Price of one unit after its coupon, never below 0. */
export function unitPriceCents(p: Product): number {
  return Math.max(0, p.priceCents - p.couponCents);
}

/** What the coupon saves on one unit (the coupon can never be worth more than the price). */
export function unitSavingsCents(p: Product): number {
  return p.priceCents - unitPriceCents(p);
}

/**
 * Ontario HST, 13% (user, 2026-11-08), a demo rate on everything including delivery. Real Ontario groceries
 * are mostly zero-rated; this is fictional like the brands. Rounded to the nearest cent.
 */
export const HST_PERCENT = 13;
export function hstCents(cents: number): number {
  return Math.round((cents * HST_PERCENT) / 100);
}

export type CartTotals = { itemCount: number; subtotalCents: number; savingsCents: number; totalCents: number };

/** Subtotal at full price, coupon savings, and what the shopper pays. Unknown products count as 0. */
export function cartTotals(cart: Cart, catalog: Catalog): CartTotals {
  let itemCount = 0;
  let subtotalCents = 0;
  let savingsCents = 0;
  for (const line of cart) {
    const p = catalog.get(line.productId);
    itemCount += line.quantity;
    if (!p) continue;
    subtotalCents += p.priceCents * line.quantity;
    savingsCents += unitSavingsCents(p) * line.quantity;
  }
  return { itemCount, subtotalCents, savingsCents, totalCents: subtotalCents - savingsCents };
}

/**
 * Splits a fee into whole-cent shares that add up exactly; the first shares take the leftover cents
 * (1000 among 3: 334, 333, 333). Used for room deliveries (Addendum A item 5).
 */
export function shareFee(feeCents: number, members: number): number[] {
  if (!Number.isSafeInteger(feeCents) || feeCents < 0 || !Number.isInteger(members) || members < 1) throw new RangeError("bad fee split");
  const base = Math.floor(feeCents / members);
  const extra = feeCents - base * members;
  return Array.from({ length: members }, (_, i) => base + (i < extra ? 1 : 0));
}
