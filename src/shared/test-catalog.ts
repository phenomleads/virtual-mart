// Small fixed catalog for unit and property tests (not the store data).
import { toCatalog, type Product } from "./catalog";

const base = { warnings: [], nutrition: null, image: null, couponExpiresOn: null } as const;

export const TEST_PRODUCTS: Product[] = [
  { ...base, id: "tomato-roma", name: "Sunny Farm Roma Tomatoes", shortName: "Roma Tomatoes", brand: "Sunny Farm", category: "Produce", sizeText: "per pound", priceCents: 349, unit: "per lb", unitPrice: "$0.77 per 100 g", couponCents: 50, couponExpiresOn: "2027-01-31", allergens: [], keywords: ["tomato", "tomatoes", "roma"] },
  { ...base, id: "tomato-cherry", name: "Sunny Farm Cherry Tomatoes", shortName: "Cherry Tomatoes", brand: "Sunny Farm", category: "Produce", sizeText: "340 g", priceCents: 499, unit: "per pint", unitPrice: "$1.66 per 100 g", couponCents: 0, allergens: [], keywords: ["tomato", "tomatoes", "cherry"] },
  { ...base, id: "milk-2", name: "Lakeview 2% Milk, 4 L", shortName: "2% Milk", brand: "Lakeview", category: "Dairy", sizeText: "4 L", priceCents: 649, unit: "each", unitPrice: "$0.16 per 100 ml", couponCents: 0, allergens: ["milk"], keywords: ["milk"] },
  { ...base, id: "peanut-butter", name: "Maple Ridge Smooth Peanut Butter, 1 kg", shortName: "Smooth Peanut Butter", brand: "Maple Ridge", category: "Pantry", sizeText: "1 kg", priceCents: 599, unit: "each", unitPrice: "$0.60 per 100 g", couponCents: 0, allergens: ["peanuts"], keywords: ["peanut", "butter"] },
];
export const TEST_CATALOG = toCatalog(TEST_PRODUCTS);
