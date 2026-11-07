// App messages between the store page and the ShopperAgent, sent next to the voice protocol.
// The server validates every client message (trust boundary); the client trusts the server.
import { z } from "zod";
import type { Allergen, Product } from "./catalog";

export const ClientMessage = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ptt_down") }),
  z.object({ type: z.literal("ptt_up") }),
  z.object({ type: z.literal("ptt_mode"), mode: z.enum(["hold", "flux"]) }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;

export type CartLineView = { productId: string; name: string; quantity: number; priceCents: number; lineTotalCents: number };
export type CartView = { lines: CartLineView[]; itemCount: number; totalCents: number; statusLine: string };

export type ServerMessage =
  | { type: "vm_state"; cart: CartView; allergies: Allergen[] | null; question: string | null }
  /** Everything said during one F hold, sent back so the page submits it as one turn (hold mode, D36). */
  | { type: "vm_utterance"; text: string }
  | { type: "vm_turn"; heard: string; reply: string; model: string; shown: Product[] }
  | { type: "vm_refused"; reason: "rate_limited" | "connection_expired" | "idle" | "catalog_unavailable"; message: string };
