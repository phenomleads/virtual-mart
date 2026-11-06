// Loads the catalog from D1 and validates every row (trust boundary: the database could hold bad data).
import { z } from "zod";
import { ALLERGENS, toCatalog, type Catalog, type Product } from "../shared/catalog";

const jsonArray = <T extends z.ZodType>(item: T) =>
  z.string().transform((s, ctx) => {
    try {
      return JSON.parse(s) as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "not JSON" });
      return z.NEVER;
    }
  }).pipe(z.array(item));

const Row = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  brand: z.string().min(1),
  price_cents: z.number().int().positive(),
  unit: z.string().min(1),
  unit_price: z.string().min(1),
  coupon_cents: z.number().int().nonnegative(),
  allergens: jsonArray(z.enum(ALLERGENS)),
  warnings: jsonArray(z.string()),
  keywords: jsonArray(z.string()),
});

export async function loadProducts(db: D1Database): Promise<Product[]> {
  const { results } = await db.prepare("SELECT id, name, brand, price_cents, unit, unit_price, coupon_cents, allergens, warnings, keywords FROM products ORDER BY name").all();
  return results.map((raw) => {
    const r = Row.parse(raw);
    return { id: r.id, name: r.name, brand: r.brand, priceCents: r.price_cents, unit: r.unit, unitPrice: r.unit_price, couponCents: r.coupon_cents, allergens: r.allergens, warnings: r.warnings, keywords: r.keywords };
  });
}

export async function loadCatalog(db: D1Database): Promise<Catalog> {
  return toCatalog(await loadProducts(db));
}
