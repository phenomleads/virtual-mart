// What the store assistant is waiting for, and the pure transition that runs when the shopper answers.
// The model only classifies the answer (D49); everything here is code. Property 1: the cart changes only
// when a cart change is pending and the answer is "yes".
import { applyCartChange, cartItemCount, cartTotalCents, type Cart, type CartChange } from "./cart";
import { hstCents, unitPriceCents } from "./pricing";
import { describeProduct, type Allergen, type Catalog } from "./catalog";
import { formatDollars } from "./money";

export const MAX_UNCLEAR = 2;

export type Pending =
  | { kind: "cart_change"; change: CartChange; unclear: number }
  | { kind: "choice"; productIds: string[]; quantity: number; unclear: number }
  | { kind: "allergy_question"; unclear: number }
  | { kind: "allergy_confirm"; allergens: Allergen[]; unclear: number }
  /**
   * Voice checkout (Requirement 8.7), paid on delivery; code places it after a yes. `room` is the name of
   * the shopper's neighborhood room when the order will share that room's delivery (Addendum A), else alone.
   */
  | { kind: "place_order"; unclear: number; room?: string };

/** The model's reading of the shopper's answer. "option" is 1-based. */
export type Answer = { kind: "yes" } | { kind: "no" } | { kind: "option"; option: number } | { kind: "allergies"; allergens: Allergen[] } | { kind: "unclear" };

export type ShopperState = {
  cart: Cart;
  /** null = never answered the allergy question (Requirement 17.1). */
  allergies: Allergen[] | null;
  pending: Pending | null;
};

/** `effect` asks the agent to do something only it can do (place the order) after the shopper said yes. */
export type Transition = { state: ShopperState; reply: string; effect?: "place_order" };

export function allergyList(allergens: readonly Allergen[]): string {
  return allergens.length === 0 ? "no food allergies" : allergens.join(" and ");
}

export const ALLERGY_QUESTION =
  "Before we shop: do you have any food allergies? For example milk, eggs, peanuts, tree nuts, wheat, soy, sesame, fish or shellfish. Say none if you have none.";

export function questionFor(p: Pending, catalog: Catalog, allergies: readonly Allergen[]): string {
  switch (p.kind) {
    case "cart_change": {
      const product = catalog.get(p.change.productId);
      if (!product) return "Sorry, I lost track of that product.";
      if (p.change.action === "remove") return `Remove ${product.name} from your cart? Say yes or no.`;
      const verb = p.change.action === "add" ? "Add" : "Change to";
      // The description puts the allergy warning before the question (Requirement 17.3).
      return `${describeProduct(product, allergies)}. ${verb} ${p.change.quantity} of ${product.name}, ${formatDollars(unitPriceCents(product) * p.change.quantity)}${product.couponCents > 0 ? " with the coupon" : ""}? Say yes or no.`;
    }
    case "choice": {
      const options = p.productIds.map((id, n) => {
        const product = catalog.get(id);
        return `Option ${n + 1}: ${product ? describeProduct(product, allergies) : "a product we no longer carry"}.`;
      });
      return `${options.join(" ")} Which option?`;
    }
    case "allergy_question":
      return ALLERGY_QUESTION;
    case "allergy_confirm":
      return `Your allergy list will be: ${allergyList(p.allergens)}. Is that right? Say yes or no.`;
    case "place_order":
      return p.room
        ? `Place your order now, shared with your ${p.room} neighbors and paid when it arrives? The delivery is up to $10.00 for now, split among the orders placed in the room by the end of its hour, when you are charged the final price. To deliver alone instead, choose Go to checkout. Say yes or no.`
        : "Place your order now, delivered to you alone for $10.00 and paid when it arrives? To share the delivery with neighbors, enter a room on your dashboard first. Say yes or no.";
  }
}

export function cartStatusLine(cart: Cart, catalog: Catalog): string {
  const n = cartItemCount(cart);
  const items = cartTotalCents(cart, catalog);
  return `Your cart has ${n} item${n === 1 ? "" : "s"}, ${formatDollars(items + hstCents(items))} with tax.`;
}

/**
 * True when the words are clearly a new request, not an answer to the waiting question (user test
 * 2026-11-08: "do you have cheese?" was read as an answer twice). Yes, no, option numbers and "add it"
 * stay answers, so they never match here.
 */
export function isNewRequest(text: string): boolean {
  return /\b(?:do|does)\s+(?:you|they|the store)\s+(?:have|sell|carry|stock)\b|\bhave you got\b|\b(?:looking|searching)\s+for\b|\bshow me\b|\bsearch for\b|\bfind me\b|\bwhat else\b|\bwhere (?:is|are)\b|\bhow much (?:is|are|does)\b|\b(?:any|your)\s+(?:coupons?|deals?|specials?)\b/i.test(text);
}

const THEME_TALK_RE = /\b(light|dark)\s+(?:mode|theme)\b/i;

/** Recognizes "switch to light mode" / "switch to dark mode" and variants in code (Requirement 10.4). */
export function themeTalk(text: string): "light" | "dark" | null {
  const m = THEME_TALK_RE.exec(text);
  if (!m || !m[1]) return null;
  return m[1].toLowerCase() === "light" ? "light" : "dark";
}

const BARE_YES_RE = /^(?:yes|yeah|yep|yup|sure|okay|ok|yes\s+please|yeah\s+please|sure\s+thing|sure\s+please|okay\s+please|ok\s+please)$/i;

/** True when the whole utterance is a bare yes phrase with no product or number words (Requirement 17). */
export function isBareYes(text: string): boolean {
  const cleaned = text.trim().replace(/^[.,!?;:'"\s]+|[.,!?;:'"\s]+$/g, "").replace(/\s+/g, " ");
  return BARE_YES_RE.test(cleaned);
}

/**
 * Pure follow-up for a bare "yes" when nothing is pending (Requirement 17.1-17.4, Property 4):
 * - 0 recent products -> null (fall through to normal handling, cart unchanged)
 * - 1 recent product  -> pending cart_change (add quantity 1), cart unchanged
 * - >=2 recent products -> pending choice of first 3, cart unchanged
 */
export function resolveBareYes(
  state: ShopperState,
  recentProductIds: readonly string[],
  catalog: Catalog,
): Transition | null {
  if (state.pending !== null) return null;
  const validIds = recentProductIds.filter((id) => catalog.has(id));
  if (validIds.length === 0) return null;
  const allergies = state.allergies ?? [];
  if (validIds.length === 1 && validIds[0]) {
    const next: Pending = {
      kind: "cart_change",
      change: { action: "add", productId: validIds[0], quantity: 1 },
      unclear: 0,
    };
    return { state: { ...state, pending: next }, reply: questionFor(next, catalog, allergies) };
  }
  const next: Pending = {
    kind: "choice",
    productIds: validIds.slice(0, 3),
    quantity: 1,
    unclear: 0,
  };
  return { state: { ...state, pending: next }, reply: questionFor(next, catalog, allergies) };
}

const MENTIONS_ALLERGY = /\ballerg(?:y|ies|ic)\b|\bintoleran(?:t|ce)\b/i;
const ASKS_FOR_LIST = /\b(?:what|which)\b[^?]*\b(?:my|i)\b[^?]*\ballerg|\b(?:what|which)\s+(?:food\s+)?allergies\s+(?:do|have|did)\b|\b(?:read|tell me|list|remind me of|say)\b[^?]*\bmy\s+(?:food\s+)?allerg|\bmy\s+(?:saved\s+)?allergies\s*\?/i;
const CHANGES_LIST =
  /\b(?:update|change|edit|correct|fix|add|remove|delete|take off|clear)\b[^.?]*\ballerg|\ballerg\w*\b[^.?]*\b(?:changed|anymore|any more)\b|\bno longer\b[^.?]*\ballerg|\bi(?:'m| am)\s+(?:also\s+|now\s+|not\s+)?(?:\w+\s+){0,2}?(?:allergic|intolerant)\b|\bi\s+(?:also\s+|now\s+)?(?:have|got)\s+(?:an?\s+)?(?:\w+\s+){0,3}(?:allergy|allergies|intolerance)\b|\b(?:no|don't have any|do not have any|without)\s+(?:food\s+)?allergies\b|\bmy\s+only\s+allergy\b|\bmy\s+allergies\s+are\b/i;
// A question about products ("do you have anything I'm allergic to?", "is this safe for my allergies?")
// is a store question, not a change; "can you update my allergies" is a change.
const PRODUCT_QUESTION = /^\s*(?:is|are|does|do|will|should|which|what)\b/i;

/**
 * What the shopper says about their own allergy list, read in code so a change never depends on the model
 * (user, 2026-11-09): "ask" = read the saved list back, "change" = work out a new list and ask to confirm.
 * null = not about the saved list (questions about products' allergens go to the store assistant as usual).
 */
export function allergyTalk(text: string): "ask" | "change" | null {
  if (!MENTIONS_ALLERGY.test(text)) return null;
  if (CHANGES_LIST.test(text) && !(PRODUCT_QUESTION.test(text) && !/\b(?:update|change|edit|add|remove|delete|clear)\b/i.test(text))) return "change";
  if (ASKS_FOR_LIST.test(text)) return "ask";
  return null;
}

/** "Your saved allergies are peanuts and milk." Read back by code, never by the model. */
export function savedAllergiesLine(allergens: readonly Allergen[]): string {
  return allergens.length ? `Your saved allergies are ${allergyList(allergens)}.` : "You have no food allergies saved.";
}

/** Same allergens, in any order. */
export function sameAllergies(a: readonly Allergen[] | null, b: readonly Allergen[] | null): boolean {
  if (a === null || b === null) return a === b;
  return a.length === b.length && a.every((x) => b.includes(x));
}

/** Applies the shopper's classified answer to whatever is pending. Pure. */
export function resolveAnswer(state: ShopperState, answer: Answer, catalog: Catalog): Transition {
  const p = state.pending;
  if (!p) return { state, reply: "" };
  const allergies = state.allergies ?? [];
  const cleared = { ...state, pending: null };

  if (answer.kind === "unclear" || !fits(p, answer)) {
    const unclear = p.unclear + 1;
    if (unclear >= MAX_UNCLEAR && p.kind !== "allergy_question") return { state: cleared, reply: "I'll leave that for now. Nothing was changed. Hold F when you want something else." };
    const again = { ...p, unclear: Math.min(unclear, MAX_UNCLEAR) };
    return { state: { ...state, pending: again }, reply: `Sorry, I didn't catch that. ${questionFor(again, catalog, allergies)}` };
  }

  switch (p.kind) {
    case "cart_change": {
      if (answer.kind === "no") return { state: cleared, reply: "Okay, I did not change your cart." };
      const result = applyCartChange(state.cart, p.change, catalog);
      if (!result.ok) return { state: cleared, reply: `Sorry, I couldn't do that: ${reasonText(result.reason)}. Your cart is unchanged.` };
      return { state: { ...cleared, cart: result.cart }, reply: `Done. ${cartStatusLine(result.cart, catalog)}` };
    }
    case "choice": {
      if (answer.kind === "no") return { state: cleared, reply: "Okay, I did not add anything." };
      // A "yes" to a list of options does not say which one, so it is treated as unclear by fits().
      const productId = answer.kind === "option" ? p.productIds[answer.option - 1] : undefined;
      if (!productId) throw new Error("choice answer passed fits() but names no option"); // unreachable by fits()
      const next: Pending = { kind: "cart_change", change: { action: "add", productId, quantity: p.quantity }, unclear: 0 };
      return { state: { ...state, pending: next }, reply: questionFor(next, catalog, allergies) };
    }
    case "allergy_question": {
      const allergens = answer.kind === "allergies" ? answer.allergens : [];
      const next: Pending = { kind: "allergy_confirm", allergens, unclear: 0 };
      return { state: { ...state, pending: next }, reply: questionFor(next, catalog, allergies) };
    }
    case "allergy_confirm": {
      if (answer.kind === "no") {
        const ask: Pending = { kind: "allergy_question", unclear: 0 };
        return { state: { ...state, pending: ask }, reply: `Okay, let's try again. ${ALLERGY_QUESTION}` };
      }
      return { state: { ...cleared, allergies: p.allergens }, reply: `Saved: ${allergyList(p.allergens)}. I'll warn you about these. What can I find for you?` };
    }
    case "place_order":
      if (answer.kind === "no") return { state: cleared, reply: "Okay, I did not place the order. Your cart is unchanged." };
      return { state: cleared, reply: "", effect: "place_order" };
  }
}

/** Which answers make sense for each question. Anything else counts as unclear. */
function fits(p: Pending, a: Answer): boolean {
  switch (p.kind) {
    case "cart_change":
    case "allergy_confirm":
    case "place_order":
      return a.kind === "yes" || a.kind === "no";
    case "choice":
      return a.kind === "no" || (a.kind === "option" && a.option >= 1 && a.option <= p.productIds.length);
    case "allergy_question":
      return a.kind === "allergies" || a.kind === "no";
  }
}

function reasonText(reason: "unknown_product" | "not_in_cart" | "bad_quantity" | "over_limit"): string {
  return {
    unknown_product: "we don't carry that product",
    not_in_cart: "that product is not in your cart",
    bad_quantity: "the amount must be between 1 and 20",
    over_limit: "a cart line can have at most 20",
  }[reason];
}
