import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ALLERGENS, type Allergen } from "./catalog";
import { questionFor, resolveAnswer, type Answer, type Pending, type ShopperState } from "./conversation";
import { TEST_CATALOG, TEST_PRODUCTS } from "./test-catalog";

const ids = TEST_PRODUCTS.map((p) => p.id);
const allergensArb = fc.uniqueArray(fc.constantFrom(...ALLERGENS)) as fc.Arbitrary<Allergen[]>;
const cartArb = fc.uniqueArray(fc.record({ productId: fc.constantFrom(...ids), quantity: fc.integer({ min: 1, max: 20 }) }), { selector: (l) => l.productId });
const pendingArb: fc.Arbitrary<Pending | null> = fc.oneof(
  fc.constant(null),
  fc.record({ kind: fc.constant("cart_change" as const), change: fc.record({ action: fc.constantFrom("add" as const, "remove" as const, "set_quantity" as const), productId: fc.constantFrom(...ids), quantity: fc.integer({ min: 1, max: 20 }) }), unclear: fc.integer({ min: 0, max: 1 }) }),
  fc.record({ kind: fc.constant("choice" as const), productIds: fc.uniqueArray(fc.constantFrom(...ids), { minLength: 2, maxLength: 3 }), quantity: fc.integer({ min: 1, max: 5 }), unclear: fc.integer({ min: 0, max: 1 }) }),
  fc.record({ kind: fc.constant("allergy_question" as const), unclear: fc.integer({ min: 0, max: 1 }) }),
  fc.record({ kind: fc.constant("allergy_confirm" as const), allergens: allergensArb, unclear: fc.integer({ min: 0, max: 1 }) }),
);
const stateArb: fc.Arbitrary<ShopperState> = fc.record({ cart: cartArb, allergies: fc.option(allergensArb, { nil: null }), pending: pendingArb });
const answerArb: fc.Arbitrary<Answer> = fc.oneof(
  fc.constant({ kind: "yes" as const }),
  fc.constant({ kind: "no" as const }),
  fc.constant({ kind: "unclear" as const }),
  fc.integer({ min: -1, max: 5 }).map((option) => ({ kind: "option" as const, option })),
  allergensArb.map((allergens) => ({ kind: "allergies" as const, allergens })),
);

describe("conversation examples", () => {
  it("yes applies a pending add", () => {
    const state: ShopperState = { cart: [], allergies: [], pending: { kind: "cart_change", change: { action: "add", productId: "tomato-roma", quantity: 2 }, unclear: 0 } };
    const t = resolveAnswer(state, { kind: "yes" }, TEST_CATALOG);
    expect(t.state.cart).toEqual([{ productId: "tomato-roma", quantity: 2 }]);
    expect(t.state.pending).toBeNull();
  });
  it("a yes to a list of options is unclear, and the second unclear cancels", () => {
    const state: ShopperState = { cart: [], allergies: [], pending: { kind: "choice", productIds: ["tomato-roma", "tomato-cherry"], quantity: 1, unclear: 0 } };
    const once = resolveAnswer(state, { kind: "yes" }, TEST_CATALOG);
    expect(once.state.pending).toMatchObject({ kind: "choice", unclear: 1 });
    const twice = resolveAnswer(once.state, { kind: "yes" }, TEST_CATALOG);
    expect(twice.state.pending).toBeNull();
    expect(twice.state.cart).toEqual([]);
  });
  it("allergies are saved only after the shopper confirms (17.2, 17.6)", () => {
    const asked: ShopperState = { cart: [], allergies: null, pending: { kind: "allergy_question", unclear: 0 } };
    const named = resolveAnswer(asked, { kind: "allergies", allergens: ["peanuts"] }, TEST_CATALOG);
    expect(named.state.allergies).toBeNull();
    const saved = resolveAnswer(named.state, { kind: "yes" }, TEST_CATALOG);
    expect(saved.state.allergies).toEqual(["peanuts"]);
  });
});

describe("Property 1: the cart changes only after a yes to a cart change (Requirement 8.11)", () => {
  it("holds for any state and any answer", () => {
    fc.assert(
      fc.property(stateArb, answerArb, (state, answer) => {
        const next = resolveAnswer(state, answer, TEST_CATALOG).state;
        const changed = JSON.stringify(next.cart) !== JSON.stringify(state.cart);
        return !changed || (state.pending?.kind === "cart_change" && answer.kind === "yes");
      }),
      { numRuns: 3000 },
    );
  });
});

describe("Property 4: allergy warning always comes before the question (Requirement 17.4)", () => {
  it("every proposal of a product containing a saved allergy names the allergen before the question", () => {
    fc.assert(
      // Any allergen list on the product, not only the test catalog's: its products have at most one allergen
      // each, so a warning that named only the first allergen passed (mutation study 2026-11-11).
      fc.property(fc.constantFrom(...ids), allergensArb, allergensArb, fc.integer({ min: 1, max: 20 }), (productId, productAllergens, saved, quantity) => {
        const base = TEST_CATALOG.get(productId);
        if (!base) return false;
        const product = { ...base, allergens: productAllergens };
        const catalog = new Map(TEST_CATALOG).set(productId, product);
        const text = questionFor({ kind: "cart_change", change: { action: "add", productId, quantity }, unclear: 0 }, catalog, saved);
        const hits = product.allergens.filter((a) => saved.includes(a));
        if (hits.length === 0) return !text.includes("Warning:");
        // Only the warning sentence counts, so an allergen word elsewhere in the text cannot pass it.
        const start = text.indexOf("Warning:");
        const sentence = start < 0 ? "" : text.slice(start, text.indexOf(".", start) + 1);
        return start >= 0 && start < text.indexOf("Say yes or no") && hits.every((a) => sentence.includes(a));
      }),
      { numRuns: 1000 },
    );
  });
});

describe("new request while a question waits (user test 2026-11-08)", () => {
  it("treats product questions as new requests and answers as answers", async () => {
    const { isNewRequest } = await import("./conversation");
    for (const s of ["do you have cheese", "Do you sell eggs?", "show me the bread", "I'm looking for milk", "any coupons today"]) expect(isNewRequest(s)).toBe(true);
    for (const s of ["yes", "no thanks", "the second one", "add it", "yeah sure, go ahead", "I have no allergies", "milk"]) expect(isNewRequest(s)).toBe(false);
  });
});

describe("talk about the shopper's own allergies (user, 2026-11-09)", () => {
  it("reads changes, list questions and product questions apart", async () => {
    const { allergyTalk } = await import("./conversation");
    const change = [
      "I'm allergic to peanuts",
      "I am also allergic to milk",
      "I'm not allergic to eggs anymore",
      "I have a sesame allergy",
      "I have no allergies",
      "I don't have any allergies now",
      "please update my allergies",
      "can you change my allergies",
      "add milk to my allergies",
      "remove peanuts from my allergies",
      "my only allergy is soy",
      "my allergies are milk and eggs",
      "I'm lactose intolerant",
    ];
    const ask = ["what are my allergies", "Which allergies do I have?", "tell me my allergies", "read my food allergies"];
    const neither = ["do you have anything I'm allergic to", "is the granola safe for my allergies", "what allergens are in the granola", "do you have tomatoes", "add two roma tomatoes", "yes"];
    expect(change.filter((s) => allergyTalk(s) !== "change")).toEqual([]);
    expect(ask.filter((s) => allergyTalk(s) !== "ask")).toEqual([]);
    expect(neither.filter((s) => allergyTalk(s) !== null)).toEqual([]);
  });

  it("compares allergy lists in any order", async () => {
    const { sameAllergies } = await import("./conversation");
    expect([sameAllergies(["milk", "eggs"], ["eggs", "milk"]), sameAllergies(["milk"], ["milk", "eggs"]), sameAllergies(null, []), sameAllergies(null, null)]).toEqual([true, false, false, true]);
  });
});
