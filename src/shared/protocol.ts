// App messages between the store page and the ShopperAgent, sent next to the voice protocol.
// The server validates every client message (trust boundary); the client trusts the server.
import { z } from "zod";
import type { Allergen, Product } from "./catalog";
import type { OrderView } from "./orders";

export const ClientMessage = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ptt_down") }),
  z.object({ type: z.literal("ptt_up") }),
  z.object({ type: z.literal("ptt_mode"), mode: z.enum(["hold", "flux"]), theme: z.enum(["dark", "light"]).optional() }),
  /** Cart buttons (phase 2 Requirement 7): the click is the keyed confirmation; 0 removes the line. */
  z.object({ type: z.literal("cart_set"), productId: z.string().min(1).max(64), quantity: z.number().int().min(0).max(20) }),
  /** Checkout (phase 2 Requirement 8): delivery alone, or shared with the shopper's room (Addendum A); no real payment. */
  z.object({
    type: z.literal("place_order"),
    delivery: z.discriminatedUnion("kind", [z.object({ kind: z.literal("alone") }), z.object({ kind: z.literal("room") })]),
    payment: z.enum(["on_delivery", "fictional_card"]),
  }),
  /** One finished line this shopper said at their room's block party, for the shared room log. */
  z.object({ type: z.literal("room_line"), text: z.string().min(1).max(300) }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;

export type CartLineView = { productId: string; name: string; shortName: string; brand: string; sizeText: string; unit: string; image: string | null; quantity: number; priceCents: number; unitPriceCents: number; savedCents: number; lineTotalCents: number };
/** totalCents is items after coupons; taxCents is HST on it; withTaxCents is what the items cost. */
export type CartView = { lines: CartLineView[]; itemCount: number; subtotalCents: number; savingsCents: number; totalCents: number; taxCents: number; withTaxCents: number; statusLine: string };
export type ConversationLine = { role: "shopper" | "assistant"; text: string };

export type ServerMessage =
  | { type: "vm_state"; cart: CartView; allergies: Allergen[] | null; question: string | null; conversation?: ConversationLine[] }
  /** Everything said during one F hold, sent back so the page submits it as one turn (hold mode, D36). */
  | { type: "vm_utterance"; text: string }
  | { type: "vm_turn"; heard: string; reply: string; model: string; shown: Product[] }
  /** One line for the screen reader after a cart button (phase 2 Requirement 7.3). */
  | { type: "vm_status"; text: string }
  /** The order just placed; `notice` is set for a room order (shown at that room's Block party). */
  | { type: "vm_order"; order: OrderView; spoken: string; notice: string | null }
  /** Voice command changed the theme (Phase 3 F2, Requirement 10.4). */
  | { type: "vm_theme"; theme: "dark" | "light" }
  /** other_tab: the same username opened Virtual Mart in another tab, which replaced this one (Addendum A item 16). */
  | { type: "vm_refused"; reason: "rate_limited" | "connection_expired" | "idle" | "catalog_unavailable" | "order_refused" | "other_tab"; message: string };
