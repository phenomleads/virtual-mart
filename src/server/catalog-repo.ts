// Loads the catalog from D1 and validates every row (trust boundary: the database could hold bad data).
import { z } from "zod";
import { ALLERGENS, toCatalog, type Catalog, type Product } from "../shared/catalog";

const jsonArray = <T extends z.ZodType>(item: T) =>
  z
    .string()
    .transform((s, ctx) => {
      try {
        return JSON.parse(s) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "not JSON" });
        return z.NEVER;
      }
    })
    .pipe(z.array(item));

const num = z.number().nullable();
const Row = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  brand: z.string().min(1),
  price_cents: z.number().int().positive(),
  unit: z.string().min(1),
  unit_price: z.string().min(1),
  coupon_amount_cents: z.number().int().nonnegative().nullable(),
  coupon_expires_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  short_name: z.string().min(1),
  category: z.string().min(1),
  size_text: z.string().min(1),
  image: z.string().nullable(),
  allergens: jsonArray(z.enum(ALLERGENS)),
  warnings: jsonArray(z.string()),
  keywords: jsonArray(z.string()),
  cnf_food_code: z.string().nullable(),
  cnf_description: z.string().nullable(),
  energy_kcal: num,
  protein_g: num,
  fat_g: num,
  carbohydrate_g: num,
  sugars_g: num,
  fibre_g: num,
  sodium_mg: num,
});

const COUPON_COLUMNS = new Set(["coupon_amount_cents", "coupon_expires_on"]);
const COLUMNS = Object.keys(Row.shape)
  .map((k) => (COUPON_COLUMNS.has(k) ? `c.${k.replace("coupon_", "")} AS ${k}` : `p.${k}`))
  .join(", ");

/** Today in Toronto as YYYY-MM-DD (coupons end at the end of their last day, D73). */
export function torontoDate(now = new Date()): string {
  return now.toLocaleDateString("sv-SE", { timeZone: "America/Toronto" });
}

export async function loadProducts(db: D1Database, today = torontoDate()): Promise<Product[]> {
  const { results } = await db.prepare(`SELECT ${COLUMNS} FROM products p LEFT JOIN coupons c ON c.product_id = p.id ORDER BY p.name`).all();
  return results.map((raw) => {
    const r = Row.parse(raw);
    const nutrition =
      r.cnf_food_code && r.cnf_description
        ? { cnfFoodCode: r.cnf_food_code, cnfDescription: r.cnf_description, energyKcal: r.energy_kcal, proteinG: r.protein_g, fatG: r.fat_g, carbohydrateG: r.carbohydrate_g, sugarsG: r.sugars_g, fibreG: r.fibre_g, sodiumMg: r.sodium_mg }
        : null;
    const active = r.coupon_amount_cents !== null && r.coupon_expires_on !== null && today <= r.coupon_expires_on;
    const couponCents = active ? Math.min(r.coupon_amount_cents ?? 0, r.price_cents) : 0;
    return { id: r.id, name: r.name, brand: r.brand, priceCents: r.price_cents, unit: r.unit, unitPrice: r.unit_price, couponCents, couponExpiresOn: active ? r.coupon_expires_on : null, shortName: r.short_name, category: r.category, sizeText: r.size_text, image: r.image, allergens: r.allergens, warnings: r.warnings, keywords: r.keywords, nutrition };
  });
}

export async function loadCatalog(db: D1Database): Promise<Catalog> {
  return toCatalog(await loadProducts(db));
}
