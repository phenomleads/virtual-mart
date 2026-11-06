import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { rewriteForSpeech as R } from "./speech-rewriter";

describe("Speech_Rewriter examples (Requirement 7.7)", () => {
  it.each([
    ["Roma tomatoes, $3.49 per lb", "Roma tomatoes, 3 dollars and 49 cents per pound"],
    ["$1.00 each", "1 dollar each"],
    ["$0.99", "99 cents"],
    ["$1.01", "1 dollar and 1 cent"],
    ["$1,234.50 total", "1234 dollars and 50 cents total"],
    ["Oat beverage, 1.89 L", "Oat beverage, 1.89 litres"],
    ["Granola, 500g", "Granola, 500 grams"],
    ["2 lbs of apples", "2 pounds of apples"],
    ["$4.99/lb", "4 dollars and 99 cents per pound"],
  ])("%s", (input, expected) => {
    expect(R(input)).toBe(expected);
  });
});

// Strings biased towards the tricky characters, plus fully random strings.
const tricky = fc.stringMatching(/^[$0-9.,/ a-zLgbsper]{0,40}$/);
const anyText = fc.oneof(fc.string({ maxLength: 60 }), tricky);

describe("Property 5: Speech_Rewriter is stable (Requirement 7.9)", () => {
  it("is idempotent", () => {
    fc.assert(fc.property(anyText, (s) => R(R(s)) === R(s)), { numRuns: 2000 });
  });

  it("leaves no $ and no whole-word lb", () => {
    fc.assert(fc.property(anyText, (s) => !R(s).includes("$") && !/\blb\b/i.test(R(s))), { numRuns: 2000 });
  });

  it("changes nothing when there is nothing to rewrite", () => {
    const plain = anyText.filter((s) => !s.includes("$") && !/lb/i.test(s) && !/\d\s*[Lg]\b/.test(s));
    fc.assert(fc.property(plain, (s) => R(s) === s), { numRuns: 2000 });
  });
});
