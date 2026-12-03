// Phase 2 design Property 3: the scaled Stage fits the window and keeps 16:9.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { STAGE_HEIGHT, STAGE_WIDTH, stageScale } from "./stage-fit";

describe("stage fit", () => {
  it("Property 3: fits inside any window, keeps 16:9 and touches two edges", () => {
    fc.assert(
      fc.property(fc.integer({ min: 200, max: 8000 }), fc.integer({ min: 200, max: 5000 }), (w, h) => {
        const s = stageScale(w, h);
        const sw = STAGE_WIDTH * s;
        const sh = STAGE_HEIGHT * s;
        expect(sw).toBeLessThanOrEqual(w + 1e-6);
        expect(sh).toBeLessThanOrEqual(h + 1e-6);
        expect(Math.abs(sw / sh - 16 / 9)).toBeLessThan(1e-9);
        expect(Math.abs(sw - w) < 1e-6 || Math.abs(sh - h) < 1e-6).toBe(true);
      }),
    );
  });
});
