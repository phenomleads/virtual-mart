import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { destinationPoint, distanceKm } from "./geo";

const arbPoint = fc.record({
  lat: fc.double({ min: -80, max: 80, noNaN: true, noDefaultInfinity: true }),
  lon: fc.double({ min: -180, max: 180, noNaN: true, noDefaultInfinity: true }),
});
const arbOntarioOrCalifornia = fc.oneof(
  fc.record({
    lat: fc.double({ min: 41.6, max: 56.9, noNaN: true, noDefaultInfinity: true }),
    lon: fc.double({ min: -95.2, max: -74.3, noNaN: true, noDefaultInfinity: true }),
  }),
  fc.record({
    lat: fc.double({ min: 32.5, max: 42.0, noNaN: true, noDefaultInfinity: true }),
    lon: fc.double({ min: -124.5, max: -114.1, noNaN: true, noDefaultInfinity: true }),
  }),
);
const arbKm = fc.double({ min: 0.1, max: 100, noNaN: true, noDefaultInfinity: true });
const arbBearing = fc.double({ min: 0, max: 359.9999, noNaN: true, noDefaultInfinity: true });

describe("Feature: phase3-addons, Property 2: Distance and map markers", () => {
  it("satisfies identity, symmetry, and destinationPoint round-trip", () => {
    fc.assert(
      fc.property(arbPoint, arbPoint, arbBearing, arbKm, (a, b, deg, km) => {
        expect(distanceKm(a, a)).toBe(0);
        expect(Math.abs(distanceKm(a, b) - distanceKm(b, a))).toBeLessThan(1e-9);
        const dest = destinationPoint(a, deg, km);
        expect(Math.abs(distanceKm(a, dest) - km)).toBeLessThan(0.01);
      }),
      { numRuns: 150 },
    );
  });

  it("places N, E, S, and W 10 km markers within 10 ± 0.1 km for any Ontario or California center", () => {
    fc.assert(
      fc.property(arbOntarioOrCalifornia, (center) => {
        for (const bearing of [0, 90, 180, 270]) {
          const marker = destinationPoint(center, bearing, 10);
          expect(Math.abs(distanceKm(center, marker) - 10)).toBeLessThan(0.1);
        }
      }),
      { numRuns: 150 },
    );
  });
});
