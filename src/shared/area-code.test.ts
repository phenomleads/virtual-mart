import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { AREA_CODE_REFUSAL, normalizeAreaCode } from "./area-code";
import { lookupArea } from "./area-lookup";

const CA_FIRST_CHARS = [..."ABCEGHJKLMNPRSTVXY"];
const CA_LETTER_CHARS = [..."ABCEGHJKLMNPRSTVWXYZ"];
const FORBIDDEN_CA_LETTERS = [..."DFIOQU"];
const FORBIDDEN_CA_FIRST = [..."WZ"];
const DIGITS = [..."0123456789"];

const arbCaFirst = fc.constantFrom(...CA_FIRST_CHARS);
const arbCaLetter = fc.constantFrom(...CA_LETTER_CHARS);
const arbDigit = fc.constantFrom(...DIGITS);
const arbOuterSpace = fc.string({ unit: fc.constantFrom(" ", "\t"), maxLength: 3 });

function applyCase(ch: string, lower: boolean): string {
  return lower ? ch.toLowerCase() : ch.toUpperCase();
}

const arbValidCanadian = fc
  .tuple(
    arbOuterSpace,
    arbCaFirst,
    fc.boolean(),
    arbDigit,
    arbCaLetter,
    fc.boolean(),
    fc.constantFrom("", " ", "-"),
    arbDigit,
    arbCaLetter,
    fc.boolean(),
    arbDigit,
    arbOuterSpace,
  )
  .map(([lead, c1, l1, d1, c2, l2, sep, d2, c3, l3, d3, trail]) => {
    const fsa = `${applyCase(c1, l1)}${d1}${applyCase(c2, l2)}`;
    return `${lead}${fsa}${sep}${d2}${applyCase(c3, l3)}${d3}${trail}`;
  });

const arbValidCanadianFsa = fc
  .tuple(arbOuterSpace, arbCaFirst, fc.boolean(), arbDigit, arbCaLetter, fc.boolean(), arbOuterSpace)
  .map(([lead, c1, l1, d1, c2, l2, trail]) => `${lead}${applyCase(c1, l1)}${d1}${applyCase(c2, l2)}${trail}`);

const arbValidUsZip = fc
  .tuple(
    arbOuterSpace,
    fc.string({ unit: arbDigit, minLength: 5, maxLength: 5 }),
    fc.option(fc.string({ unit: arbDigit, minLength: 4, maxLength: 4 }), { nil: null }),
    arbOuterSpace,
  )
  .map(([lead, zip5, plus4, trail]) => `${lead}${zip5}${plus4 ? `-${plus4}` : ""}${trail}`);

const validCleanedRe =
  /^([ABCEGHJKLMNPRSTVXY]\d[ABCEGHJKLMNPRSTVWXYZ](?:[ -]?\d[ABCEGHJKLMNPRSTVWXYZ]\d)?|\d{5}(?:-\d{4})?)$/;

describe("Feature: phase3-addons, Property 1: Code normalization", () => {
  it("normalizes any valid 6-char Canadian postal code spelling to A1A 1A1 and is idempotent on displayCode", () => {
    fc.assert(
      fc.property(arbValidCanadian, (input) => {
        const res = normalizeAreaCode(input);
        const country = res.ok ? res.country : null;
        const keyLen = res.ok ? res.lookupKey.length : 0;
        const dispLen = res.ok ? res.displayCode.length : 0;
        const roundTrip = res.ok ? normalizeAreaCode(res.displayCode) : null;
        expect([res.ok, country, keyLen, dispLen, roundTrip]).toEqual([true, "CA", 3, 7, res]);
      }),
      { numRuns: 150 },
    );
  });

  it("normalizes any valid 3-char Canadian FSA (e.g. m5v -> M5V) and is idempotent on displayCode", () => {
    fc.assert(
      fc.property(arbValidCanadianFsa, (input) => {
        const res = normalizeAreaCode(input);
        const country = res.ok ? res.country : null;
        const keyLen = res.ok ? res.lookupKey.length : 0;
        const dispLen = res.ok ? res.displayCode.length : 0;
        const roundTrip = res.ok ? normalizeAreaCode(res.displayCode) : null;
        expect([res.ok, country, keyLen, dispLen, roundTrip]).toEqual([true, "CA", 3, 3, res]);
      }),
      { numRuns: 150 },
    );
  });

  it("normalizes any valid US 5-digit ZIP or ZIP+4 and is idempotent on displayCode", () => {
    fc.assert(
      fc.property(arbValidUsZip, (input) => {
        const res = normalizeAreaCode(input);
        const country = res.ok ? res.country : null;
        const keyLen = res.ok ? res.lookupKey.length : 0;
        const dispLen = res.ok ? res.displayCode.length : 0;
        const roundTrip = res.ok ? normalizeAreaCode(res.displayCode) : null;
        expect([res.ok, country, keyLen, dispLen, roundTrip]).toEqual([true, "US", 5, 5, res]);
      }),
      { numRuns: 150 },
    );
  });

  it("refuses any string that does not match valid Canadian or US forms, including D/F/I/O/Q/U and W/Z first letters", () => {
    const arbInvalidCa = fc
      .tuple(
        fc.oneof(fc.constantFrom(...FORBIDDEN_CA_FIRST), fc.constantFrom(...FORBIDDEN_CA_LETTERS)),
        arbDigit,
        fc.oneof(arbCaLetter, fc.constantFrom(...FORBIDDEN_CA_LETTERS)),
      )
      .map(([a, b, c]) => `${a}${b}${c}`);

    const arbArbitraryInvalid = fc
      .oneof(arbInvalidCa, fc.string({ maxLength: 16 }))
      .filter((s) => !validCleanedRe.test(s.trim().toUpperCase()));

    fc.assert(
      fc.property(arbArbitraryInvalid, (input) => {
        expect(normalizeAreaCode(input)).toEqual({ ok: false, message: AREA_CODE_REFUSAL });
      }),
      { numRuns: 200 },
    );
  });

  it("looks up Ontario FSAs (M5V) and California ZCTAs (94103) and returns null outside those regions (H2X, 10001)", () => {
    const m5v = lookupArea("M5V");
    expect(m5v).not.toBeNull();
    expect(m5v?.lat).toBeCloseTo(43.6384, 2);
    expect(m5v?.lon).toBeCloseTo(-79.4043, 2);

    const sf = lookupArea("94103");
    expect(sf).not.toBeNull();
    expect(sf?.lat).toBeCloseTo(37.77, 1);
    expect(sf?.lon).toBeCloseTo(-122.41, 1);

    expect(lookupArea("H2X")).toBeNull();
    expect(lookupArea("10001")).toBeNull();
  });
});
