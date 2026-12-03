import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TimerRegistry } from "./timers";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

type Op = { op: "once"; name: string; ms: number } | { op: "clear"; name: string } | { op: "advance"; ms: number };
const name = fc.constantFrom("hold", "reply", "call", "idle");
const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({ op: fc.constant("once" as const), name, ms: fc.integer({ min: 0, max: 200_000 }) }),
  fc.record({ op: fc.constant("clear" as const), name }),
  fc.record({ op: fc.constant("advance" as const), ms: fc.integer({ min: 0, max: 200_000 }) }),
);

describe("timer registry", () => {
  it("replacing a name cancels the old timer", () => {
    const r = new TimerRegistry();
    const first = vi.fn<() => void>();
    const second = vi.fn<() => void>();
    r.once("call", 100, first);
    r.once("call", 100, second);
    vi.advanceTimersByTime(100);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
    expect(r.size).toBe(0);
  });
});

describe("Property 8: no leaked timers (Requirement 15.3)", () => {
  it("after any operations, clearAll leaves no pending timer and nothing fires later", () => {
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 30 }), (ops) => {
        const r = new TimerRegistry();
        let firedAfterClear = 0;
        let cleared = false;
        for (const o of ops) {
          if (o.op === "once") r.once(o.name, o.ms, () => { if (cleared) firedAfterClear++; });
          if (o.op === "clear") r.clear(o.name);
          if (o.op === "advance") vi.advanceTimersByTime(o.ms);
        }
        // At most one timer per name, ever.
        if (r.size > 4) return false;
        r.clearAll();
        cleared = true;
        vi.advanceTimersByTime(1_000_000);
        return r.size === 0 && vi.getTimerCount() === 0 && firedAfterClear === 0;
      }),
      { numRuns: 500 },
    );
  });
});
