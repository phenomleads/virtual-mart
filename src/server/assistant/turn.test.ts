import { describe, expect, it } from "vitest";
import { claimsCartChange, isAddRequest, quantityIn } from "./turn";

describe("add request parsing", () => {
  it.each([
    ["add two tomatoes", 2],
    ["add one carton of milk", 1],
    ["I'd like 3 loaves of bread", 3],
    ["add some milk", 1],
    ["add 40 eggs", 20],
  ])("%s -> %i", (text, n) => {
    expect(isAddRequest(text)).toBe(true);
    expect(quantityIn(text)).toBe(n);
  });
  it("questions are not add requests", () => {
    expect(isAddRequest("do you have tomatoes")).toBe(false);
  });
});

describe("claim guard (ADR002)", () => {
  it.each([
    "I have added one Lakeview Old Cheddar Cheese to your cart.",
    "I've added it.",
    "I added two tomatoes to your cart.",
    "Your milk has been removed.",
    "The granola is now in your cart.",
    "Okay, I'll put it in.",
  ])("flags: %s", (text) => {
    expect(claimsCartChange(text)).toBe(true);
  });

  it.each([
    "Would you like to hear more?",
    "Sunny Farm Roma Tomatoes are $3.49 per lb.",
    "Your cart has 2 items, $11.28 with tax.",
    "Tomatoes can be added to salads.",
  ])("allows: %s", (text) => {
    expect(claimsCartChange(text)).toBe(false);
  });
});
