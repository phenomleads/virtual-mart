// One model turn of the store assistant (Requirement 7, 8, 9; ADR002). The model gets read tools and
// proposal tools only; no tool changes the cart. A proposal ends the turn with a question written by code.
import { generateText, hasToolCall, stepCountIs, tool, type LanguageModel } from "ai";
import { z } from "zod";
import { cartStatusLine, questionFor, savedAllergiesLine, type Pending, type ShopperState } from "../../shared/conversation";
import { ALLERGENS, ambiguousCandidates, couponProducts, isCouponRequest, describeForModel, describeProduct, searchCatalog, type Catalog, type Product } from "../../shared/catalog";
import { cartTotalCents } from "../../shared/cart";
import { formatDollars } from "../../shared/money";

export const MAX_SPOKEN_PRODUCTS = 3; // Q24
const MAX_STEPS = 4;

export type History = { role: "user" | "assistant"; content: string }[];
export type TurnOutcome = { reply: string; state: ShopperState; shown: Product[]; toolCalls: string[]; modelSilent: boolean };

const SYSTEM = `You are the store assistant at Virtual Mart, a grocery store. You speak out loud to one shopper, who may be blind or a senior.
Rules:
- Only talk about products from the product list below or from search_catalog. Never invent products, prices, coupons or label facts. If nothing matches, say Virtual Mart does not carry it.
- For each product you mention: name, price and unit, any coupon, and any allergen or label warning. Mention at most ${MAX_SPOKEN_PRODUCTS} products, then ask if they want to hear more.
- The "Shopper's saved allergies" line below is always the shopper's current list. It overrides anything said earlier in the conversation, including earlier warnings. Check every product you mention against it.
- If a product contains one of the shopper's saved allergies, say that warning first.
- You cannot change the saved allergies, and you must never say that you saved, noted or updated them.
- When the shopper asks about sugar, salt, sodium, calories, fat or protein, say the number from the product's Nutrition data, per 100 grams. Never answer with only "high" or "low".
- You cannot change the cart, and you must never say that you added, removed or changed anything. When the shopper asks to add, remove or change the amount of a product, including short requests like "add one", "add it" or "yes, add that" about the product just discussed, call propose_cart_change in this turn with that product's id. Never ask "shall I add it?" or "does that look right?" yourself: the tool asks the shopper for you.
- If the shopper asks to add a kind of product and more than one product matches, call propose_choice with the matching ids. Never pick one for them.
- If the shopper wants to change their saved allergies, call propose_allergy_change.
- When the shopper asks about coupons, deals or sales, use the products above or call list_coupons; say how much each coupon saves and when it ends.
- Keep replies short: at most three sentences. Plain words, no lists, no markdown, no emojis.`;

function cartText(state: ShopperState, catalog: Catalog): string {
  if (state.cart.length === 0) return "empty";
  const lines = state.cart.map((l) => `${l.quantity} x ${catalog.get(l.productId)?.name ?? l.productId} (id ${l.productId})`);
  return `${lines.join("; ")}. Total ${formatDollars(cartTotalCents(state.cart, catalog))}`;
}

const CLAIM = /\b(?:i(?:'ve| have)?|i'll|we(?:'ve| have)?)\s+(?:just\s+)?(?:added|removed|put|placed|updated|changed|taken)\b|\b(?:has|have)\s+been\s+(?:added|removed|updated)\b|\bis\s+now\s+in\s+your\s+cart\b|\badded\s+(?:it|them|that|one|\w+)\s+to\s+your\s+cart\b/i;

/** True when the shopper asks to put something in the cart ("add tomatoes", "I'd like some milk"). */
export function isAddRequest(text: string): boolean {
  return /\b(add|put|buy|get me|i(?:'d| would) like|i want|i need)\b/i.test(text);
}

const NUMBER_WORDS: Record<string, number> = { one: 1, a: 1, an: 1, two: 2, couple: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

/** Amount named in an add request ("add two tomatoes" -> 2); 1 when none is named; at most 20. */
export function quantityIn(text: string): number {
  const digits = text.match(/\b(\d{1,2})\b/);
  if (digits) return Math.min(20, Math.max(1, Number(digits[1])));
  const word = text.toLowerCase().match(/\b(one|two|couple|three|four|five|six|seven|eight|nine|ten)\b/);
  return word ? (NUMBER_WORDS[word[1] ?? "one"] ?? 1) : 1;
}

/** True when text tells the shopper their cart changed. Only code-written replies may say that. */
export function claimsCartChange(text: string): boolean {
  return CLAIM.test(text);
}

const ALLERGY_CLAIM = /\b(?:i(?:'ve| have|'ll| will)?|we(?:'ve| have|'ll| will)?)\s+(?:just\s+|now\s+)?(?:save|saved|update|updated|note|noted|change|changed|add|added|remove|removed|record|recorded|made a note of)\b[^.!?]*\ballerg|\ballerg\w*\b[^.!?]*\b(?:has|have)\s+been\s+(?:saved|updated|changed|noted|recorded|added|removed)\b/i;

/** True when text tells the shopper their saved allergies changed. Only code saves them, after a yes. */
export function claimsAllergyChange(text: string): boolean {
  return ALLERGY_CLAIM.test(text);
}

export async function modelTurn(model: LanguageModel, signal: AbortSignal, text: string, state: ShopperState, catalog: Catalog, history: History, recent: readonly Product[]): Promise<TurnOutcome> {
  const allergies = state.allergies ?? [];
  // Search in code with the shopper's own words, so most turns need one model call (spike 02 latency fix).
  const pre = isCouponRequest(text) ? couponProducts(catalog) : searchCatalog(catalog, text);
  const shown = new Map(pre.map((p) => [p.id, p]));
  let next: ShopperState = { ...state, pending: null };
  let codeReply: string | null = null; // a proposal ends the turn with a code-written question
  const toolCalls: string[] = [];

  const propose = (pending: Pending) => {
    next = { ...next, pending };
    codeReply = questionFor(pending, catalog, allergies);
  };

  const result = await generateText({
    model,
    abortSignal: signal,
    system: `${SYSTEM}

Shopper's saved allergies: ${allergies.length ? allergies.join(", ") : "none"}.
Current cart (Requirement 7.6): ${cartText(state, catalog)}.
Products matching the shopper's words:
${pre.length ? pre.map((p) => `- id ${p.id}: ${describeForModel(p, allergies)}`).join("\n") : "- none"}
Products discussed in the last turn (for requests like "add one" or "add it"):
${recent.length ? recent.map((p) => `- id ${p.id}: ${p.name}`).join("\n") : "- none"}`,
    messages: [...history, { role: "user", content: text }],
    stopWhen: [stepCountIs(MAX_STEPS), hasToolCall("propose_cart_change"), hasToolCall("propose_choice"), hasToolCall("propose_allergy_change")],
    tools: {
      search_catalog: tool({
        description: "Search the store for products. Use when the product list above does not answer the request.",
        inputSchema: z.object({ query: z.string().min(1) }),
        execute: async ({ query }) => {
          toolCalls.push("search_catalog");
          const found = searchCatalog(catalog, query);
          for (const p of found) shown.set(p.id, p);
          return found.length ? found.map((p) => ({ id: p.id, description: describeForModel(p, allergies) })) : { result: "No products found. Virtual Mart does not carry this." };
        },
      }),
      list_coupons: tool({
        description: "List every product with a coupon today: price, amount saved and the last day.",
        inputSchema: z.object({}),
        execute: async () => {
          toolCalls.push("list_coupons");
          const deals = couponProducts(catalog);
          for (const p of deals) shown.set(p.id, p);
          return deals.length ? deals.map((p) => ({ id: p.id, description: describeForModel(p, allergies) })) : { result: "There are no coupons today." };
        },
      }),
      read_cart: tool({
        description: "Read the shopper's cart.",
        inputSchema: z.object({}),
        execute: async () => {
          toolCalls.push("read_cart");
          return { cart: cartText(next, catalog), status: cartStatusLine(next.cart, catalog) };
        },
      }),
      propose_cart_change: tool({
        description: "Propose adding, removing or changing the amount of ONE product. Does not change the cart; the shopper must say yes.",
        inputSchema: z.object({ action: z.enum(["add", "remove", "set_quantity"]), productId: z.string(), quantity: z.number().int().min(1).max(20).default(1) }),
        execute: async ({ action, productId, quantity }) => {
          toolCalls.push("propose_cart_change");
          const product = catalog.get(productId);
          if (!product) return { error: `Unknown product id ${productId}. Use an id from the product list or search_catalog.` };
          shown.set(product.id, product);
          const inCart = next.cart.some((l) => l.productId === productId);
          if (action === "remove" && !inCart) return { error: "That product is not in the cart." };
          if (action !== "remove") {
            // Ambiguity guard (ADR002): code, not the model, decides when the shopper must pick.
            const options = ambiguousCandidates(catalog, text, productId);
            if (options) {
              for (const p of options) shown.set(p.id, p);
              propose({ kind: "choice", productIds: options.slice(0, MAX_SPOKEN_PRODUCTS).map((p) => p.id), quantity, unclear: 0 });
              return { status: "Several products match; the shopper will pick an option." };
            }
          }
          // "set quantity" for a product not in the cart means "add" (spike 02 eval finding).
          propose({ kind: "cart_change", change: { action: action === "set_quantity" && !inCart ? "add" : action, productId, quantity }, unclear: 0 });
          return { status: "Waiting for the shopper to say yes or no." };
        },
      }),
      propose_choice: tool({
        description: "When several products match, offer them as numbered options. Does not change the cart.",
        inputSchema: z.object({ productIds: z.array(z.string()).min(2).max(MAX_SPOKEN_PRODUCTS), quantity: z.number().int().min(1).max(20).default(1) }),
        execute: async ({ productIds, quantity }) => {
          toolCalls.push("propose_choice");
          const products = productIds.map((id) => catalog.get(id));
          if (products.some((p) => !p)) return { error: "Unknown product id. Use ids from the product list or search_catalog." };
          for (const p of products) if (p) shown.set(p.id, p);
          propose({ kind: "choice", productIds, quantity, unclear: 0 });
          return { status: "Waiting for the shopper to pick an option." };
        },
      }),
      propose_allergy_change: tool({
        description: "Propose replacing the shopper's saved allergy list. Does not save; the shopper must say yes.",
        inputSchema: z.object({ allergens: z.array(z.enum(ALLERGENS)) }),
        execute: async ({ allergens }) => {
          toolCalls.push("propose_allergy_change");
          // Until the shopper confirms, warnings keep using the old list (Requirement 17.6).
          propose({ kind: "allergy_confirm", allergens: [...new Set(allergens)], unclear: 0 });
          return { status: "Waiting for the shopper to say yes or no." };
        },
      }),
    },
  });

  // Choice guard (ADR002): the shopper asked to add something that matches several products, and the model
  // listed them in its own words instead of calling propose_choice (eval 2026-11-06). Code makes the
  // proposal, so "option two" or "no" has something to act on.
  // Same for one matching product: a model once wrote "Add to cart? Say yes or no." itself, so the
  // shopper's yes had nothing to confirm. Only code writes that question.
  if (!codeReply && isAddRequest(text) && pre[0]) {
    const quantity = quantityIn(text);
    const options = ambiguousCandidates(catalog, text, pre[0].id);
    if (options) {
      console.warn(JSON.stringify({ event: "choice_guard", text: text.slice(0, 120) }));
      for (const p of options) shown.set(p.id, p);
      propose({ kind: "choice", productIds: options.slice(0, MAX_SPOKEN_PRODUCTS).map((p) => p.id), quantity, unclear: 0 });
    } else if (pre.length === 1) {
      console.warn(JSON.stringify({ event: "proposal_guard", text: text.slice(0, 120) }));
      propose({ kind: "cart_change", change: { action: "add", productId: pre[0].id, quantity }, unclear: 0 });
    }
  }
  // Claim guard (ADR002): the model may not say the cart changed; only code changes it, after a yes.
  // Seen 2026-11-06: "I have added one Lakeview Old Cheddar Cheese to your cart" with an empty cart.
  const modelText = result.text.trim();
  if (!codeReply && claimsAllergyChange(modelText)) {
    console.warn(JSON.stringify({ event: "allergy_claim_guard", text: modelText.slice(0, 200) }));
    codeReply = `I haven't changed your allergies. ${savedAllergiesLine(allergies)} To change them, say for example: I'm allergic to milk, or use your dashboard.`;
  } else if (!codeReply && claimsCartChange(modelText)) {
    console.warn(JSON.stringify({ event: "claim_guard", text: modelText.slice(0, 200) }));
    codeReply = `I haven't changed your cart. ${cartStatusLine(next.cart, catalog)} To add something, say the product and how many, for example: add two Roma tomatoes.`;
  }
  // Empty-reply guard (Requirement 9.8): never answer a blind shopper with silence.
  const spoken = codeReply ?? modelText;
  const facts = [...shown.values()].slice(0, MAX_SPOKEN_PRODUCTS).map((p) => describeProduct(p, allergies));
  const reply = spoken || (facts.length ? `${facts.join(". ")}.` : "Sorry, could you say that again?");
  return { reply, state: next, shown: [...shown.values()], toolCalls, modelSilent: !spoken };
}
