import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { IDLE, pttStep, type PttEffect, type PttEvent, type PttKey, type PttState } from "./ptt-machine";

function run(events: PttEvent[]): { state: PttState; effects: PttEffect[] } {
  let state = IDLE;
  const effects: PttEffect[] = [];
  for (const e of events) {
    const r = pttStep(state, e);
    state = r.state;
    effects.push(...r.effects);
  }
  return { state, effects };
}
const down = (code: string, extra: Partial<Extract<PttEvent, { type: "keydown" }>> = {}): PttEvent => ({ type: "keydown", code, repeat: false, modifier: false, typing: false, ...extra });

describe("push-to-talk examples (Requirement 5)", () => {
  it("a tap shorter than the arm time does nothing", () => {
    expect(run([down("KeyF"), { type: "keyup", code: "KeyF" }]).effects.filter((e) => e.type === "activate")).toEqual([]);
  });
  it("first key wins: J is ignored while F is held", () => {
    const r = run([down("KeyF"), { type: "armed", key: "F" }, down("KeyJ"), { type: "armed", key: "J" }]);
    expect(r.state).toEqual({ phase: "active", key: "F" });
  });
  it("Ctrl+F, auto-repeat and typing never open a hold", () => {
    expect(run([down("KeyF", { modifier: true })]).state).toEqual(IDLE);
    expect(run([down("KeyF", { repeat: true })]).state).toEqual(IDLE);
    expect(run([down("KeyF", { typing: true })]).state).toEqual(IDLE);
  });
  it("releases an active J hold immediately if Command (Meta) is pressed on macOS", () => {
    const r = run([down("KeyJ"), { type: "armed", key: "J" }, down("MetaLeft", { modifier: true, meta: true })]);
    expect(r.state).toEqual(IDLE);
    expect(r.effects).toContainEqual({ type: "release", key: "J", reason: "meta" });
  });
});

const keyArb = fc.constantFrom<PttKey>("F", "J");
const eventArb: fc.Arbitrary<PttEvent> = fc.oneof(
  fc.record({ type: fc.constant("keydown" as const), code: fc.constantFrom("KeyF", "KeyJ", "KeyA", "Space", "MetaLeft"), repeat: fc.boolean(), modifier: fc.boolean(), meta: fc.boolean(), typing: fc.boolean() }),
  fc.record({ type: fc.constant("keyup" as const), code: fc.constantFrom("KeyF", "KeyJ", "KeyA", "MetaLeft") }),
  fc.record({ type: fc.constant("armed" as const), key: keyArb }),
  fc.record({ type: fc.constant("cancel" as const), reason: fc.constantFrom("blur" as const, "cap" as const, "hidden" as const, "meta" as const) }),
);

describe("Property 6: F and J are never both active (Requirement 5.10)", () => {
  it("activations and releases alternate, one key at a time, and every release matches the active key", () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 60 }), (events) => {
        let active: PttKey | null = null;
        for (const e of run(events).effects) {
          if (e.type === "activate") {
            if (active !== null) return false;
            active = e.key;
          }
          if (e.type === "release") {
            if (active !== e.key) return false;
            active = null;
          }
        }
        return true;
      }),
      { numRuns: 3000 },
    );
  });
});
