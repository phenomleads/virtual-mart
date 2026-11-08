// Orders and group delivery (phase 2 Requirements 8, 9). Pure: types, totals and the fee share.
import type { Cart } from "./cart";
import type { Catalog } from "./catalog";
import { cartTotals, shareFee } from "./pricing";
import type { CartLineView } from "./protocol";

export const DELIVERY_FEE_CENTS = 1000; // $10.00, split among a group (PRD01 D82)
export const GROUP_MAX_MEMBERS = 10;
export const GROUP_OPEN_MS = 30 * 60 * 1000; // a group takes members for 30 minutes after it opens
export const ORDER_RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // "Your orders" keeps 30 days (P2-Q6)
export const MAX_ORDERS_KEPT = 20;

export type Payment = "on_delivery" | "fictional_card";
export type Delivery = { kind: "alone" } | { kind: "group"; groupId: string; closesAt: number };
export type DeliveryRequest = { kind: "alone" } | { kind: "new_group" } | { kind: "join"; groupId: string };

export type Order = {
  id: string;
  placedAt: number;
  lines: CartLineView[];
  itemCount: number;
  subtotalCents: number;
  savingsCents: number;
  itemsCents: number;
  delivery: Delivery;
  deliveryFeeCents: number; // the shopper's share when the order was placed
  payment: Payment;
  totalCents: number;
};

/** An order as shown in "Your orders": for an open group, the share as it is now. */
export type OrderView = Order & { currentFeeCents: number; currentTotalCents: number; groupMembers: number | null; groupOpen: boolean };

export type GroupView = { id: string; openedBy: string; closesAt: number; members: number; shareIfJoinCents: number };

/** What the order costs: the cart with coupons plus the shopper's delivery share (design Property 5). */
export function orderTotals(cart: Cart, catalog: Catalog, deliveryFeeCents: number): { itemCount: number; subtotalCents: number; savingsCents: number; itemsCents: number; totalCents: number } {
  const t = cartTotals(cart, catalog);
  return { itemCount: t.itemCount, subtotalCents: t.subtotalCents, savingsCents: t.savingsCents, itemsCents: t.totalCents, totalCents: t.totalCents + deliveryFeeCents };
}

/** The share of member number `index` (0 = first to join) in a group of `members`. */
export function memberShare(index: number, members: number): number {
  const shares = shareFee(DELIVERY_FEE_CENTS, Math.max(1, members));
  return shares[Math.min(Math.max(0, index), shares.length - 1)] ?? DELIVERY_FEE_CENTS;
}

/** "10:35 PM" in Toronto time, for spoken and shown group times. */
export function torontoTime(ms: number): string {
  return new Date(ms).toLocaleTimeString("en-US", { timeZone: "America/Toronto", hour: "numeric", minute: "2-digit" });
}

/** True when the shopper asks to finish shopping by voice ("check out", "place my order"). */
export function isOrderRequest(text: string): boolean {
  return /\b(check ?out|place (?:my|the|an|our) order|order (?:it|them|now)|finish (?:my )?shopping|i(?:'m| am) done shopping)\b/i.test(text);
}
