import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MicQueue, type MicPort } from "./mic-queue";

/** Fake SDK: each call takes a few microtask turns and fails if another call is still running (ERR1100). */
function fakeMic(steps: number): MicPort & { overlaps: number } {
  let on = false;
  let busy = false;
  const mic = {
    overlaps: 0,
    isOn: () => on,
    async run(next: boolean) {
      if (busy) {
        mic.overlaps++;
        throw new Error("ERR1100 concurrent call");
      }
      busy = true;
      for (let i = 0; i < steps; i++) await Promise.resolve();
      on = next;
      busy = false;
    },
    enable: () => mic.run(true),
    disable: () => mic.run(false),
  };
  return mic;
}

describe("mic queue example", () => {
  it("press then release before the first call finishes ends with the mic off", async () => {
    let j = false;
    const mic = fakeMic(3);
    const q = new MicQueue(mic, () => j, () => {});
    j = true;
    void q.sync();
    j = false;
    await q.sync();
    expect(mic.isOn()).toBe(false);
    expect(mic.overlaps).toBe(0);
  });
});

describe("Property 7: room mic matches J (Requirement 10.8)", () => {
  it("for any J press/release sequence, once the queue is empty the mic equals J and no calls overlapped", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.boolean(), { maxLength: 30 }), fc.integer({ min: 0, max: 4 }), fc.array(fc.integer({ min: 0, max: 3 }), { maxLength: 30 }), async (presses, steps, gaps) => {
        let j = false;
        const mic = fakeMic(steps);
        const q = new MicQueue(mic, () => j, () => {});
        let last: Promise<void> = Promise.resolve();
        for (const [i, p] of presses.entries()) {
          j = p;
          last = q.sync();
          for (let k = 0; k < (gaps[i] ?? 0); k++) await Promise.resolve();
        }
        await last;
        return mic.isOn() === j && mic.overlaps === 0;
      }),
      { numRuns: 500 },
    );
  });
});
