import { describe, expect, it } from "vitest";
import { claimsCartChange } from "./turn";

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
    "Your cart has 2 items, $9.98 total.",
    "Tomatoes can be added to salads.",
  ])("allows: %s", (text) => {
    expect(claimsCartChange(text)).toBe(false);
  });
});
