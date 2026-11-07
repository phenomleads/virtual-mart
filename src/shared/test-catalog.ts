// Small fixed catalog for unit and property tests (not the store data).
import { toCatalog, type Product } from "./catalog";

export const TEST_PRODUCTS: Product[] = [
  { id: "tomato-roma", name: "Sunny Farm Roma Tomatoes", brand: "Sunny Farm", priceCents: 349, unit: "per lb", unitPrice: "$0.77 per 100 g", couponCents: 50, allergens: [], warnings: [], keywords: ["tomato", "tomatoes", "roma"], nutrition: null },
  { id: "tomato-cherry", name: "Sunny Farm Cherry Tomatoes", brand: "Sunny Farm", priceCents: 499, unit: "per pint", unitPrice: "$1.66 per 100 g", couponCents: 0, allergens: [], warnings: [], keywords: ["tomato", "tomatoes", "cherry"], nutrition: null },
  { id: "milk-2", name: "Lakeview 2% Milk, 4 L", brand: "Lakeview", priceCents: 649, unit: "each", unitPrice: "$0.16 per 100 ml", couponCents: 0, allergens: ["milk"], warnings: [], keywords: ["milk"], nutrition: null },
  { id: "peanut-butter", name: "Maple Ridge Smooth Peanut Butter, 1 kg", brand: "Maple Ridge", priceCents: 599, unit: "each", unitPrice: "$0.60 per 100 g", couponCents: 0, allergens: ["peanut"], warnings: [], keywords: ["peanut", "butter"], nutrition: null },
];

export const TEST_CATALOG = toCatalog(TEST_PRODUCTS);
