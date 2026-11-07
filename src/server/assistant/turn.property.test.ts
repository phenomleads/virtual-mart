// Property 3 (Requirement 9.7): for any model output, every product shown or proposed is a catalog product
// with catalog data, and every price in a code-written question is the catalog coupon price times quantity.
// The model is replaced by MockLanguageModelV4 (ai/test) that plays a random script of tool calls and text,
// including made-up product ids and made-up product names.
import * as fc from "fast-check";
import { MockLanguageModelV4 } from "ai/test";
import { describe, it } from "vitest";
import type { ShopperState } from "../../shared/conversation";
import { formatDollars } from "../../shared/money";
import { unitPriceCents } from "../../shared/pricing";
import { TEST_CATALOG, TEST_PRODUCTS } from "../../shared/test-catalog";
import { modelTurn } from "./turn";

const realIds = TEST_PRODUCTS.map((p) => p.id);
const idArb = fc.oneof(fc.constantFrom(...realIds), fc.constantFrom("caviar-gold", "tomato-heirloom", "", "milk-2 "), fc.string({ maxLength: 12 }));
type Step = { toolName: string; input: unknown } | { text: string };
const stepArb: fc.Arbitrary<Step> = fc.oneof(
  fc.record({ toolName: fc.constant("search_catalog"), input: fc.record({ query: fc.constantFrom("tomatoes", "milk", "caviar", "peanut butter", "x") }) }),
  fc.record({ toolName: fc.constant("read_cart"), input: fc.constant({}) }),
  fc.record({ toolName: fc.constant("propose_cart_change"), input: fc.record({ action: fc.constantFrom("add", "remove", "set_quantity"), productId: idArb, quantity: fc.integer({ min: -1, max: 25 }) }) }),
  fc.record({ toolName: fc.constant("propose_choice"), input: fc.record({ productIds: fc.array(idArb, { minLength: 0, maxLength: 4 }), quantity: fc.integer({ min: 1, max: 5 }) }) }),
  fc.record({ text: fc.constantFrom("We have Golden Caviar for $1.00.", "Sunny Farm Roma Tomatoes are $0.10 today.", "", "Here you go.") }),
);
const stateArb: fc.Arbitrary<ShopperState> = fc.record({
  cart: fc.uniqueArray(fc.record({ productId: fc.constantFrom(...realIds), quantity: fc.integer({ min: 1, max: 20 }) }), { selector: (l) => l.productId }),
  allergies: fc.constant([]),
  pending: fc.constant(null),
});

function scriptedModel(steps: Step[]): MockLanguageModelV4 {
  let call = 0;
  const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } };
  return new MockLanguageModelV4({
    doGenerate: async () => {
      const step = steps[call];
      call += 1;
      if (!step || "text" in step) return { content: [{ type: "text", text: step && "text" in step ? step.text : "" }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
      return { content: [{ type: "tool-call", toolCallId: `c${call}`, toolName: step.toolName, input: JSON.stringify(step.input) }], finishReason: { unified: "tool-calls", raw: undefined }, usage, warnings: [] };
    },
  });
}

describe("Property 3: no invented products or prices (Requirement 9.7)", () => {
  it("holds for any scripted model output", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(stepArb, { minLength: 1, maxLength: 5 }), stateArb, fc.constantFrom("do you have tomatoes", "add milk", "add caviar", "hello"), async (steps, state, text) => {
        const out = await modelTurn(scriptedModel(steps), new AbortController().signal, text, state, TEST_CATALOG, [], []);
        // Shown products are the catalog's own objects (same name, brand, price, unit price).
        if (!out.shown.every((p) => TEST_CATALOG.get(p.id) === p)) return false;
        const pending = out.state.pending;
        if (pending?.kind === "choice" && !pending.productIds.every((id) => TEST_CATALOG.has(id))) return false;
        if (pending?.kind === "cart_change") {
          const product = TEST_CATALOG.get(pending.change.productId);
          if (!product) return false;
          if (pending.change.action !== "remove" && !out.reply.includes(formatDollars(unitPriceCents(product) * pending.change.quantity))) return false;
        }
        // The cart itself never changes in a model turn (ADR002).
        return JSON.stringify(out.state.cart) === JSON.stringify(state.cart);
      }),
      { numRuns: 300 },
    );
  });
});
