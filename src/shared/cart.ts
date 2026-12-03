// Cart_Reducer: the only code that changes a cart (ADR002). Pure; money in whole cents.
// Invariants (Property 2): one line per product, quantity 1-20, every product exists in the catalog.
import type { Catalog } from "./catalog";
import { unitPriceCents } from "./pricing";

export const MAX_QUANTITY = 20;

export type CartLine = { productId: string; quantity: number };
export type Cart = readonly CartLine[];
export type CartChange = { action: "add" | "remove" | "set_quantity"; productId: string; quantity: number };

export type CartResult = { ok: true; cart: Cart } | { ok: false; reason: "unknown_product" | "not_in_cart" | "bad_quantity" | "over_limit" };

export function applyCartChange(cart: Cart, change: CartChange, catalog: Catalog): CartResult {
  if (!catalog.has(change.productId)) return { ok: false, reason: "unknown_product" };
  const current = cart.find((l) => l.productId === change.productId)?.quantity ?? 0;
  const others = cart.filter((l) => l.productId !== change.productId);
  if (change.action === "remove") {
    return current === 0 ? { ok: false, reason: "not_in_cart" } : { ok: true, cart: others };
  }
  if (!Number.isInteger(change.quantity) || change.quantity < 1 || change.quantity > MAX_QUANTITY) return { ok: false, reason: "bad_quantity" };
  const quantity = change.action === "add" ? current + change.quantity : change.quantity;
  if (quantity > MAX_QUANTITY) return { ok: false, reason: "over_limit" };
  // Keep the line's position when it already exists, so the shopper's list order is stable.
  const next = current === 0 ? [...cart, { productId: change.productId, quantity }] : cart.map((l) => (l.productId === change.productId ? { ...l, quantity } : l));
  return { ok: true, cart: next };
}

export function cartTotalCents(cart: Cart, catalog: Catalog): number {
  // What the shopper pays: coupon prices (phase 2 Requirement 6.2).
  return cart.reduce((sum, l) => { const p = catalog.get(l.productId); return sum + (p ? unitPriceCents(p) : 0) * l.quantity; }, 0);
}

export function cartItemCount(cart: Cart): number {
  return cart.reduce((n, l) => n + l.quantity, 0);
}
