-- Phase 2 catalog (task 3.2, catalog-v1.md, reviewed by the user 2026-11-07).
-- 1) Card fields: short name, category, size, picture.
-- 2) Allergens use Health Canada names (priority food allergens plus gluten sources and added sulfites,
--    canada.ca, checked 2026-11-07; PRD01 D77). Recipes are fictional.
-- 3) Coupons move to their own table with fixed expiry dates past the end of judging (D73). The old
--    products.coupon_cents column stays for old code during the deploy but is no longer read.
ALTER TABLE products ADD COLUMN short_name TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN category TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN size_text TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN image TEXT;
ALTER TABLE products ADD COLUMN allergen_source TEXT NOT NULL DEFAULT 'Fictional recipe; names from Health Canada priority food allergens, gluten sources and added sulphites (canada.ca)';

UPDATE products SET short_name = 'Roma Tomatoes', category = 'Produce', size_text = 'per pound', image = 'tomato-roma.jpg', allergens = '[]' WHERE id = 'tomato-roma';
UPDATE products SET short_name = 'Cherry Tomatoes', category = 'Produce', size_text = '340 g', image = 'tomato-cherry.jpg', allergens = '[]' WHERE id = 'tomato-cherry';
UPDATE products SET short_name = '2% Milk', category = 'Dairy', size_text = '4 L', image = 'milk-2.jpg', allergens = '["milk"]' WHERE id = 'milk-2';
UPDATE products SET short_name = 'Old Cheddar Cheese', category = 'Dairy', size_text = '400 g', image = 'cheddar-old.jpg', allergens = '["milk"]' WHERE id = 'cheddar-old';
UPDATE products SET short_name = 'Large Eggs', category = 'Dairy and eggs', size_text = '12 eggs', image = 'eggs-large.jpg', allergens = '["eggs"]' WHERE id = 'eggs-large';
UPDATE products SET short_name = 'Whole Wheat Bread', category = 'Bakery', size_text = '675 g', image = 'bread-whole-wheat.jpg', allergens = '["wheat","gluten sources"]' WHERE id = 'bread-whole-wheat';
UPDATE products SET short_name = 'Smooth Peanut Butter', category = 'Pantry', size_text = '1 kg', image = 'peanut-butter.jpg', allergens = '["peanuts"]' WHERE id = 'peanut-butter';
UPDATE products SET short_name = 'Honey Almond Granola', category = 'Pantry', size_text = '500 g', image = 'granola-honey-almond.jpg', allergens = '["tree nuts","wheat","gluten sources"]' WHERE id = 'granola-honey-almond';
UPDATE products SET short_name = 'Firm Tofu', category = 'Produce', size_text = '454 g', image = 'tofu-firm.jpg', allergens = '["soy"]' WHERE id = 'tofu-firm';
UPDATE products SET short_name = 'Rice Beverage', category = 'Dairy alternatives', size_text = '1.89 L', image = 'rice-beverage.jpg', allergens = '[]' WHERE id = 'rice-beverage';

CREATE TABLE coupons (
  product_id TEXT PRIMARY KEY REFERENCES products(id),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  expires_on TEXT NOT NULL CHECK (expires_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
INSERT INTO coupons (product_id, amount_cents, expires_on) VALUES
  ('tomato-roma', 50, '2027-01-31'),
  ('milk-2', 75, '2027-02-28'),
  ('eggs-large', 30, '2027-01-31'),
  ('bread-whole-wheat', 50, '2027-03-31'),
  ('granola-honey-almond', 100, '2027-02-28'),
  ('rice-beverage', 50, '2027-01-31');
