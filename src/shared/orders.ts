// Orders and room deliveries (phase 2 Requirement 8, Addendum A). Pure: types, totals and the fee share.
import type { Cart } from "./cart";
import type { Catalog } from "./catalog";
import { cartTotals, hstCents, shareFee } from "./pricing";
import type { CartLineView } from "./protocol";

export const DELIVERY_FEE_CENTS = 1000; // $10.00, split among a group (PRD01 D82)
export const ORDER_RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // "Your orders" keeps 30 days (P2-Q6)
export const MAX_ORDERS_KEPT = 20;

export type Payment = "on_delivery" | "fictional_card";
/** "room": shared with the shopper's neighborhood room, sent when its hour ends. "group" is from an older version. */
export type Delivery = { kind: "alone" } | { kind: "room"; hourId: string; roomName: string; endsAt: number } | { kind: "group"; groupId: string; closesAt: number };
export type DeliveryRequest = { kind: "alone" } | { kind: "room" };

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
  taxCents: number; // HST on items and delivery
  payment: Payment;
  totalCents: number;
};

/**
 * An order as shown in "Your orders". For a room order whose hour has not ended, the share as it is now
 * (feeFinal false); roomOrders is how many orders share that delivery. status: waiting for the room's hour
 * to end, on its way (sent today), or delivered (an earlier day).
 */
export type OrderView = Order & { currentFeeCents: number; currentTaxCents: number; currentTotalCents: number; roomOrders: number | null; feeFinal: boolean; status: "waiting" | "on_its_way" | "delivered" };

/** What the order costs: the cart with coupons plus the shopper's delivery share (design Property 5). */
export function orderTotals(cart: Cart, catalog: Catalog, deliveryFeeCents: number): { itemCount: number; subtotalCents: number; savingsCents: number; itemsCents: number; taxCents: number; totalCents: number } {
  const t = cartTotals(cart, catalog);
  const taxCents = hstCents(t.totalCents + deliveryFeeCents);
  return { itemCount: t.itemCount, subtotalCents: t.subtotalCents, savingsCents: t.savingsCents, itemsCents: t.totalCents, taxCents, totalCents: t.totalCents + deliveryFeeCents + taxCents };
}

/** Total for items already worked out plus a (possibly changed) delivery share, with HST. */
export function totalWithDelivery(itemsCents: number, feeCents: number): { taxCents: number; totalCents: number } {
  const taxCents = hstCents(itemsCents + feeCents);
  return { taxCents, totalCents: itemsCents + feeCents + taxCents };
}

/** Deliveries go out at the end of the day they are ordered (user, 2026-11-08). */
export const DELIVERY_TIME_TEXT = "by the end of today";
export function torontoDay(ms: number): string {
  return new Date(ms).toLocaleDateString("sv-SE", { timeZone: "America/Toronto" });
}

/** The share of order number `index` (0 = first to check out) when `members` orders share one delivery. */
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
