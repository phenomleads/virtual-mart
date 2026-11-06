// Speech_Rewriter (Requirement 7.7-7.9): rewrites reply text into words the text-to-speech voice reads
// naturally. Used only for speech; the screen keeps the original text (7.8).
// Guarantees (tested as properties): R(R(s)) = R(s); R(s) has no "$" and no whole-word "lb";
// R(s) = s when s has no "$", no "lb" and no "L"/"g" after a number.
import { spokenMoney } from "./money";

const MONEY = /\$(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2}))?(?!\d)/g;

export function rewriteForSpeech(text: string): string {
  return text
    .replace(MONEY, (_, d: string, c: string | undefined) => spokenMoney(Number(d.replaceAll(",", "")), c ? Number(c) : 0))
    .replaceAll("$", "dollars") // any "$" not followed by an amount
    .replace(/\bper\s+lbs?\b/gi, "per pound")
    .replace(/\/\s*lbs?\b/gi, " per pound")
    .replace(/(\d)\s*lbs?\b/gi, "$1 pounds")
    .replace(/\blbs?\b/gi, "pounds")
    .replace(/(\d)\s*L\b/g, "$1 litres")
    .replace(/(\d)\s*g\b/g, "$1 grams");
}
