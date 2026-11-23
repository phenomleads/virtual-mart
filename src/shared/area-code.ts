// Pure normalizer for Canadian postal codes (A1A 1A1 / a1a1a1 / A1A-1A1) and US 5-digit ZIP / ZIP+4 codes (Requirement 1).
export type AreaCodeResult =
  | { ok: true; country: "CA" | "US"; lookupKey: string; displayCode: string }
  | { ok: false; message: string };

export const AREA_CODE_REFUSAL = "Enter a Canadian postal code like M5V 2T6 or a US ZIP code like 94103.";
export const AREA_REGION_REFUSAL = "Only Ontario and California postal codes are supported for now.";

const CA_POSTAL_RE = /^([ABCEGHJKLMNPRSTVXY]\d[ABCEGHJKLMNPRSTVWXYZ])[ -]?(\d[ABCEGHJKLMNPRSTVWXYZ]\d)$/;
const US_ZIP_RE = /^(\d{5})(?:-\d{4})?$/;

export function normalizeAreaCode(raw: string): AreaCodeResult {
  const cleaned = raw.trim().toUpperCase();
  const caFull = CA_POSTAL_RE.exec(cleaned);
  if (caFull && caFull[1] && caFull[2]) {
    return {
      ok: true,
      country: "CA",
      lookupKey: caFull[1],
      displayCode: `${caFull[1]} ${caFull[2]}`,
    };
  }
  const usZip = US_ZIP_RE.exec(cleaned);
  if (usZip && usZip[1]) {
    return {
      ok: true,
      country: "US",
      lookupKey: usZip[1],
      displayCode: usZip[1],
    };
  }
  return { ok: false, message: AREA_CODE_REFUSAL };
}
