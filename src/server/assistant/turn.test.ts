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

describe("allergy claim guard (user, 2026-11-09: only code saves allergies)", () => {
  it("catches the model saying it saved or updated allergies, not ordinary warnings", async () => {
    const { claimsAllergyChange } = await import("./turn");
    for (const s of ["I've updated your allergies to include milk.", "I have noted your peanut allergy.", "Your allergies have been updated.", "I'll add milk to your allergies.", "We have saved your allergy list."]) expect(claimsAllergyChange(s)).toBe(true);
    for (const s of ["Warning: contains peanuts, which you said you are allergic to.", "The granola has no priority allergens.", "Since you are allergic to milk, this cheese is not for you.", "I added nothing."]) expect(claimsAllergyChange(s)).toBe(false);
  });
});
