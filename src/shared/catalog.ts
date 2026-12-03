// Catalog types and pure search/description helpers. Data lives in D1 (migrations/), loaded by the server.
import { formatDollars } from "./money";

/**
 * Allergens we track: Health Canada's priority food allergens, plus gluten sources and added sulfites, which
 * Canadian labels must also declare (canada.ca, checked 2026-11-07; PRD01 D77). American spelling (D83).
 * "wheat" stands for Health Canada's "wheat or triticale".
 */
export const ALLERGENS = ["peanuts", "tree nuts", "sesame", "milk", "eggs", "fish", "crustaceans and molluscs", "soy", "wheat", "mustard", "gluten sources", "sulfites"] as const;
export type Allergen = (typeof ALLERGENS)[number];
/** Names saved before 2026-11-07 (phase 1 list) and what they mean now. */
export const OLD_ALLERGEN_NAMES: Readonly<Record<string, Allergen>> = { peanut: "peanuts", egg: "eggs" };
export function normalizeAllergens(saved: readonly string[]): Allergen[] {
  const out = saved.map((a) => OLD_ALLERGEN_NAMES[a] ?? a).filter((a): a is Allergen => (ALLERGENS as readonly string[]).includes(a));
  return [...new Set(out)];
}

export type Product = {
  id: string;
  name: string; // includes the fictional house brand, e.g. "Sunny Farm Roma Tomatoes"
  brand: string;
  priceCents: number;
  unit: string; // how the price is quoted: "per lb", "each", "per pint"
  unitPrice: string; // shelf-label unit price, e.g. "$0.70 per 100 g"
  couponCents: number; // coupon that applies today; 0 = none or expired (coupons table, D73)
  couponExpiresOn: string | null; // YYYY-MM-DD, the last day the coupon applies
  shortName: string; // name without the brand, for product cards ("Roma Tomatoes")
  category: string;
  sizeText: string; // "340 g", "4 L", "12 eggs", "per pound"
  image: string | null; // file in public/products/
  allergens: readonly Allergen[];
  warnings: readonly string[]; // label warnings, e.g. "high in sugar"
  keywords: readonly string[];
  /** Canadian Nutrient File 2015 values per 100 g (Requirement 9.2); null until a CNF entry is linked. */
  nutrition: Nutrition | null;
};

export type Nutrition = {
  cnfFoodCode: string;
  cnfDescription: string;
  energyKcal: number | null;
  proteinG: number | null;
  fatG: number | null;
  carbohydrateG: number | null;
  sugarsG: number | null;
  fibreG: number | null;
  sodiumMg: number | null;
};

/** Short nutrition line for screens and the model, e.g. "per 100 g: 436 calories, 15 g sugars, 37 mg sodium". */
export function nutritionLine(n: Nutrition | null): string | null {
  if (!n) return null;
  const parts = [
    n.energyKcal === null ? null : `${Math.round(n.energyKcal)} calories`,
    n.sugarsG === null ? null : `${n.sugarsG} g sugars`,
    n.fatG === null ? null : `${n.fatG} g fat`,
    n.proteinG === null ? null : `${n.proteinG} g protein`,
    n.sodiumMg === null ? null : `${Math.round(n.sodiumMg)} mg sodium`,
  ].filter((p): p is string => p !== null);
  return parts.length ? `per 100 g: ${parts.join(", ")}` : null;
}

export type Catalog = ReadonlyMap<string, Product>;

export function toCatalog(products: readonly Product[]): Catalog {
  return new Map(products.map((p) => [p.id, p]));
}

/** Keyword search in code (D28: 0.02-0.16 ms for 10 products, no search engine needed). */
// Words that never name a product: amounts and request words. "add two roma tomatoes" matched the milk's
// keyword "two percent" through "two" (live test 2026-11-08).
const NOT_PRODUCT_WORDS = new Set(["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "add", "the", "and", "some", "please", "want", "like", "have", "you", "any", "need", "get", "buy", "more", "with", "for", "can", "would", "could", "show", "find", "looking", "sell", "carry", "much", "how", "what", "are", "does"]);

export function searchCatalog(catalog: Catalog, query: string): Product[] {
  const words = query.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2 && !NOT_PRODUCT_WORDS.has(w));
  if (words.length === 0) return [];
  return [...catalog.values()].filter((p) =>
    words.some((w) => p.keywords.some((k) => k === w || k.startsWith(w) || w.startsWith(k)) || p.name.toLowerCase().split(/\s+/).includes(w)),
  );
}

/**
 * When the shopper's words match several products and name nothing that tells the chosen one apart,
 * return all candidates so the shopper picks (ambiguity guard, ADR002). Example: "add tomatoes" matches
 * Roma and Cherry; neither "roma" nor "cherry" was said, so both are offered.
 */
export function ambiguousCandidates(catalog: Catalog, shopperWords: string, chosenId: string): Product[] | null {
  const candidates = searchCatalog(catalog, shopperWords);
  const chosen = candidates.find((p) => p.id === chosenId);
  if (candidates.length < 2 || !chosen) return null;
  const others = candidates.filter((p) => p.id !== chosenId);
  const unique = chosen.keywords.filter((k) => !others.some((o) => o.keywords.includes(k)));
  const said = shopperWords.toLowerCase();
  return unique.some((k) => new RegExp(`\\b${k}\\b`).test(said)) ? null : candidates;
}

/** "2027-01-31" -> "January 31, 2027" (screens and speech). */
export function longDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" });
}

/** Products with a coupon today, biggest saving first (Requirement 6.4). */
export function couponProducts(catalog: Catalog): Product[] {
  return [...catalog.values()].filter((p) => p.couponCents > 0).toSorted((a, b) => b.couponCents - a.couponCents);
}

/** True when the shopper asks about coupons, deals or sales. */
export function isCouponRequest(text: string): boolean {
  return /\b(coupons?|deals?|discounts?|on sale|sales|specials?|savings?)\b/i.test(text);
}

/** One product as a sentence, warning first when it contains a saved allergy (Requirement 17.3). */
export function describeProduct(p: Product, savedAllergies: readonly Allergen[]): string {
  const hits = p.allergens.filter((a) => savedAllergies.includes(a));
  const warning = hits.length ? `Warning: contains ${hits.join(" and ")}, which you said you are allergic to. ` : "";
  const coupon = p.couponCents > 0 ? `, ${formatDollars(Math.max(0, p.priceCents - p.couponCents))} with a coupon that saves ${formatDollars(p.couponCents)}${p.couponExpiresOn ? ` until ${longDate(p.couponExpiresOn)}` : ""}` : "";
  const label = [...p.allergens.filter((a) => !hits.includes(a)).map((a) => `contains ${a}`), ...p.warnings];
  return `${warning}${p.name}, ${formatDollars(p.priceCents)} ${p.unit}${coupon}${label.length ? `. Label: ${label.join(", ")}` : ""}`;
}

/** Description for the model only: adds nutrition so it can answer "how much sugar is in it?". */
export function describeForModel(p: Product, savedAllergies: readonly Allergen[]): string {
  const n = nutritionLine(p.nutrition);
  return n ? `${describeProduct(p, savedAllergies)}. Nutrition ${n}` : describeProduct(p, savedAllergies);
}
