// App messages between the store page and the ShopperAgent, sent next to the voice protocol.
// The server validates every client message (trust boundary); the client trusts the server.
import { z } from "zod";
import type { Allergen, Product } from "./catalog";
import type { GroupView, OrderView } from "./orders";

export const ClientMessage = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ptt_down") }),
  z.object({ type: z.literal("ptt_up") }),
  z.object({ type: z.literal("ptt_mode"), mode: z.enum(["hold", "flux"]) }),
  /** Cart buttons (phase 2 Requirement 7): the click is the keyed confirmation; 0 removes the line. */
  z.object({ type: z.literal("cart_set"), productId: z.string().min(1).max(64), quantity: z.number().int().min(0).max(20) }),
  /** Checkout (phase 2 Requirement 8): delivery alone, start a group, or join one; no real payment. */
  z.object({
    type: z.literal("place_order"),
    delivery: z.discriminatedUnion("kind", [z.object({ kind: z.literal("alone") }), z.object({ kind: z.literal("new_group") }), z.object({ kind: z.literal("join"), groupId: z.string().min(1).max(40) })]),
    payment: z.enum(["on_delivery", "fictional_card"]),
  }),
  z.object({ type: z.literal("orders_get") }),
  z.object({ type: z.literal("groups_get") }),
  z.object({ type: z.literal("group_leave"), orderId: z.string().min(1).max(40) }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;

export type CartLineView = { productId: string; name: string; shortName: string; brand: string; sizeText: string; unit: string; image: string | null; quantity: number; priceCents: number; unitPriceCents: number; savedCents: number; lineTotalCents: number };
/** totalCents is items after coupons; taxCents is HST on it; withTaxCents is what the items cost. */
export type CartView = { lines: CartLineView[]; itemCount: number; subtotalCents: number; savingsCents: number; totalCents: number; taxCents: number; withTaxCents: number; statusLine: string };

export type ServerMessage =
  | { type: "vm_state"; cart: CartView; allergies: Allergen[] | null; question: string | null }
  /** Everything said during one F hold, sent back so the page submits it as one turn (hold mode, D36). */
  | { type: "vm_utterance"; text: string }
  | { type: "vm_turn"; heard: string; reply: string; model: string; shown: Product[] }
  /** One line for the screen reader after a cart button (phase 2 Requirement 7.3). */
  | { type: "vm_status"; text: string }
  /** The order just placed; `notice` is set when a group opened or gained a member (for the Block party). */
  | { type: "vm_order"; order: OrderView; spoken: string; notice: string | null }
  | { type: "vm_orders"; orders: OrderView[] }
  | { type: "vm_groups"; groups: GroupView[] }
  | { type: "vm_refused"; reason: "rate_limited" | "connection_expired" | "idle" | "catalog_unavailable" | "order_refused"; message: string };
