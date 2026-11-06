// Catalog types and pure search/description helpers. Data lives in D1 (migrations/), loaded by the server.
import { formatDollars } from "./money";

/** Allergens we track (design: catalog chosen for allergen variety, D48). */
export const ALLERGENS = ["milk", "wheat", "peanut", "tree nuts", "egg", "soy"] as const;
export type Allergen = (typeof ALLERGENS)[number];

export type Product = {
  id: string;
  name: string; // includes the fictional house brand, e.g. "Sunny Farm Roma Tomatoes"
  brand: string;
  priceCents: number;
  unit: string; // how the price is quoted: "per lb", "each", "per pint"
  unitPrice: string; // shelf-label unit price, e.g. "$0.70 per 100 g"
  couponCents: number; // 0 = no coupon
  allergens: readonly Allergen[];
  warnings: readonly string[]; // label warnings, e.g. "high in sugar"
  keywords: readonly string[];
};

export type Catalog = ReadonlyMap<string, Product>;

export function toCatalog(products: readonly Product[]): Catalog {
  return new Map(products.map((p) => [p.id, p]));
}

/** Keyword search in code (D28: 0.02-0.16 ms for 10 products, no search engine needed). */
export function searchCatalog(catalog: Catalog, query: string): Product[] {
  const words = query.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2);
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

/** One product as a sentence, warning first when it contains a saved allergy (Requirement 17.3). */
export function describeProduct(p: Product, savedAllergies: readonly Allergen[]): string {
  const hits = p.allergens.filter((a) => savedAllergies.includes(a));
  const warning = hits.length ? `Warning: contains ${hits.join(" and ")}, which you said you are allergic to. ` : "";
  const coupon = p.couponCents > 0 ? `, coupon ${formatDollars(p.couponCents)} off` : "";
  const label = [...p.allergens.filter((a) => !hits.includes(a)).map((a) => `contains ${a}`), ...p.warnings];
  return `${warning}${p.name}, ${formatDollars(p.priceCents)} ${p.unit}${coupon}${label.length ? `. Label: ${label.join(", ")}` : ""}`;
}
