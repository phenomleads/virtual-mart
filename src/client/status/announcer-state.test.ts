import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ANNOUNCER_START, quietEnd, quietStart, stageChanged, type AnnouncerState } from "./announcer-state";

describe("Status_Announcer (Requirement 12.5, 12.6)", () => {
  it("keeps only the latest stage while quiet and says it once with the cart line", () => {
    let s = quietStart(ANNOUNCER_START).state;
    s = stageChanged(s, "Turning your words into text").state;
    s = stageChanged(s, "Store assistant is speaking").state;
    const end = quietEnd(s, "Your cart has 2 items, $8.47 total.");
    expect(end.say).toBe("Store assistant is speaking. Your cart has 2 items, $8.47 total.");
    expect(quietEnd(end.state, null).say).toBeNull();
  });

  it("never says anything while quiet, for any sequence", () => {
    type Op = { op: "stage"; text: string } | { op: "start" } | { op: "end"; cart: string | null };
    const opArb: fc.Arbitrary<Op> = fc.oneof(
      fc.record({ op: fc.constant("stage" as const), text: fc.string({ minLength: 1, maxLength: 8 }) }),
      fc.constant({ op: "start" as const }),
      fc.record({ op: fc.constant("end" as const), cart: fc.option(fc.string({ minLength: 1, maxLength: 8 }), { nil: null }) }),
    );
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 40 }), (ops) => {
        let s: AnnouncerState = ANNOUNCER_START;
        for (const o of ops) {
          const wasQuiet = s.quiet;
          const r = o.op === "stage" ? stageChanged(s, o.text) : o.op === "start" ? quietStart(s) : quietEnd(s, o.cart);
          if (wasQuiet && o.op !== "end" && r.say !== null) return false;
          s = r.state;
        }
        return true;
      }),
      { numRuns: 1000 },
    );
  });
});
