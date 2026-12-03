-- Shared, read-only catalog (design "D1"). Fictional house brands and prices set by Virtual Mart (Requirement 9.1).
-- Allergens are part of each fictional product's recipe. Nutrition from the Canadian Nutrient File is added
-- in task 4.1 (cnf_food_code stays NULL until then).
CREATE TABLE products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  unit TEXT NOT NULL,
  unit_price TEXT NOT NULL,
  coupon_cents INTEGER NOT NULL DEFAULT 0 CHECK (coupon_cents >= 0),
  allergens TEXT NOT NULL DEFAULT '[]',   -- JSON array of: milk, wheat, peanut, tree nuts, egg, soy
  warnings TEXT NOT NULL DEFAULT '[]',    -- JSON array of label warnings
  keywords TEXT NOT NULL DEFAULT '[]',    -- JSON array, lower case
  cnf_food_code TEXT
);

INSERT INTO products (id, name, brand, price_cents, unit, unit_price, coupon_cents, allergens, warnings, keywords) VALUES
  ('tomato-roma', 'Sunny Farm Roma Tomatoes', 'Sunny Farm', 349, 'per lb', '$0.77 per 100 g', 50, '[]', '[]', '["tomato","tomatoes","roma","vegetable"]'),
  ('tomato-cherry', 'Sunny Farm Cherry Tomatoes, 340 g', 'Sunny Farm', 499, 'each', '$1.47 per 100 g', 0, '[]', '[]', '["tomato","tomatoes","cherry","vegetable"]'),
  ('milk-2', 'Lakeview 2% Milk, 4 L', 'Lakeview', 649, 'each', '$0.16 per 100 ml', 0, '["milk"]', '[]', '["milk","dairy","two percent"]'),
  ('cheddar-old', 'Lakeview Old Cheddar Cheese, 400 g', 'Lakeview', 799, 'each', '$2.00 per 100 g', 0, '["milk"]', '[]', '["cheese","cheddar","dairy"]'),
  ('eggs-large', 'Maple Ridge Large Eggs, 12 pack', 'Maple Ridge', 429, 'each', '$0.36 per egg', 30, '["egg"]', '[]', '["egg","eggs"]'),
  ('bread-whole-wheat', 'Maple Ridge Whole Wheat Bread, 675 g', 'Maple Ridge', 379, 'each', '$0.56 per 100 g', 0, '["wheat"]', '[]', '["bread","wheat","loaf"]'),
  ('peanut-butter', 'Maple Ridge Smooth Peanut Butter, 1 kg', 'Maple Ridge', 599, 'each', '$0.60 per 100 g', 0, '["peanut"]', '[]', '["peanut","butter","spread"]'),
  ('granola-honey-almond', 'Maple Ridge Honey Almond Granola, 500 g', 'Maple Ridge', 599, 'each', '$1.20 per 100 g', 0, '["tree nuts","wheat"]', '["high in sugar"]', '["granola","cereal","almond","breakfast"]'),
  ('tofu-firm', 'Green Valley Firm Tofu, 454 g', 'Green Valley', 329, 'each', '$0.72 per 100 g', 0, '["soy"]', '[]', '["tofu","soy","bean curd"]'),
  ('oat-beverage', 'Lakeview Oat Beverage, 1.89 L', 'Lakeview', 449, 'each', '$0.24 per 100 ml', 0, '[]', '[]', '["oat","oats","beverage","oat milk"]');
