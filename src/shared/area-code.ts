// Pure normalizer for Canadian postal codes (3-char FSA like M5V or full 6-char like M5V 2T6) and US 5-digit ZIP / ZIP+4 codes.
export type AreaCodeResult =
  | { ok: true; country: "CA" | "US"; lookupKey: string; displayCode: string }
  | { ok: false; message: string };

export const AREA_CODE_REFUSAL = "Enter a Canadian postal code like M5V or M5H 2M9, or a US ZIP code like 94102.";
export const AREA_REGION_REFUSAL = "Virtual Mart is available only in Toronto (Ontario) and San Francisco (California).";

const CA_FSA_RE = /^([ABCEGHJKLMNPRSTVXY]\d[ABCEGHJKLMNPRSTVWXYZ])$/;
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
  const caFsa = CA_FSA_RE.exec(cleaned);
  if (caFsa && caFsa[1]) {
    return {
      ok: true,
      country: "CA",
      lookupKey: caFsa[1],
      displayCode: caFsa[1],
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
