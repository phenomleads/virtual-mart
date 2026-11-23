-- Phase 3 catalog expansion (F3, Requirements 11.1-11.8): 20 new products (30 total) and 6 new coupons (12 total).
-- Inserts only: no UPDATE or DELETE; the existing 10 products (including 2% Milk and Old Cheddar Cheese in "Dairy")
-- and 6 coupons remain unchanged.
-- Nutrition values are per 100 g from Health Canada's Canadian Nutrient File 2015 (Open Government Licence - Canada).
-- Allergens use Health Canada priority food allergens, gluten sources and added sulfites (canada.ca); each product's
-- fictional recipe and allergen source are noted below.
-- Images reuse existing public/products/*.jpg assets in this round (user override, 2026-11-21).

INSERT INTO products (
  id, name, short_name, brand, category, size_text, price_cents, unit, unit_price, coupon_cents,
  image, allergens, warnings, keywords,
  cnf_food_code, cnf_description, energy_kcal, protein_g, fat_g, carbohydrate_g, sugars_g, fibre_g, sodium_mg
) VALUES
  -- Recipe: fresh whole bananas; no priority allergens.
  ('banana-bunch', 'Sunny Farm Bananas', 'Bananas', 'Sunny Farm', 'Produce', 'per pound', 99, 'per lb', '$0.22 per 100 g', 0,
   'tomato-roma.jpg', '[]', '[]', '["banana","bananas","fruit"]',
   '1704', 'Banana, raw', 89.0, 1.09, 0.33, 22.84, 12.23, 1.7, 1.0),

  -- Recipe: fresh Gala apples; no priority allergens.
  ('apple-gala', 'Sunny Farm Gala Apples, 1.36 kg', 'Gala Apples', 'Sunny Farm', 'Produce', '1.36 kg', 549, 'each', '$0.40 per 100 g', 0,
   'tomato-cherry.jpg', '[]', '[]', '["apple","apples","gala","fruit"]',
   '1696', 'Apple, raw, with skin', 52.0, 0.26, 0.17, 13.81, 10.39, 1.9, 1.0),

  -- Recipe: whole fresh carrots; no priority allergens.
  ('carrots-bag', 'Sunny Farm Whole Carrots, 907 g', 'Whole Carrots', 'Sunny Farm', 'Produce', '907 g', 299, 'each', '$0.33 per 100 g', 0,
   'tomato-roma.jpg', '[]', '[]', '["carrot","carrots","root"]',
   '2380', 'Carrot, raw', 41.0, 0.93, 0.24, 9.58, 4.74, 2.4, 69.0),

  -- Recipe: washed baby spinach leaves; no priority allergens.
  ('spinach-baby', 'Green Valley Baby Spinach, 142 g', 'Baby Spinach', 'Green Valley', 'Produce', '142 g', 399, 'each', '$2.81 per 100 g', 50,
   'tofu-firm.jpg', '[]', '[]', '["spinach","greens","salad","leafy"]',
   '2213', 'Spinach, raw', 23.0, 2.86, 0.39, 3.63, 0.42, 2.2, 79.0),

  -- Recipe: cultured pasteurized cream and bacterial culture; contains milk.
  ('sour-cream', 'Lakeview Cultured Sour Cream, 500 mL', 'Cultured Sour Cream', 'Lakeview', 'Dairy', '500 mL', 389, 'each', '$0.78 per 100 mL', 0,
   'cheddar-old.jpg', '["milk"]', '[]', '["sour","cream","cultured"]',
   '139', 'Cream, sour, cultured, 14% M.F', 181.0, 7.0, 14.1, 7.0, 0.3, 0.0, 70.0),

  -- Recipe: pasteurized skim milk and active bacterial cultures; contains milk.
  ('yogurt-plain', 'Lakeview Plain Greek Yogurt, 750 g', 'Plain Greek Yogurt', 'Lakeview', 'Dairy and eggs', '750 g', 599, 'each', '$0.80 per 100 g', 75,
   'milk-2.jpg', '["milk"]', '[]', '["yogurt","yogourt","greek"]',
   '502157', 'Yogourt, plain, fat free (0-0.5% MF)', 38.0, 4.64, 0.05, 4.67, 4.1, 0.0, 51.0),

  -- Recipe: filtered water and whole organic soybeans; contains soy.
  ('soy-drink', 'Green Valley Original Soy Drink, 1.89 L', 'Original Soy Drink', 'Green Valley', 'Dairy alternatives', '1.89 L', 429, 'each', '$0.23 per 100 mL', 0,
   'rice-beverage.jpg', '["soy"]', '[]', '["soymilk","plant"]',
   '5241', 'Plant-based beverage, soy, original and vanilla, unenriched', 54.0, 3.27, 1.75, 6.28, 3.99, 0.5, 51.0),

  -- Recipe: enriched wheat flour, water, yeast, sesame seeds, salt; contains wheat, gluten sources, sesame.
  ('bagels-plain', 'Maple Ridge Sesame Bagels, 6 pack', 'Sesame Bagels', 'Maple Ridge', 'Bakery', '6 bagels', 449, 'each', '$0.75 per bagel', 50,
   'bread-whole-wheat.jpg', '["wheat","gluten sources","sesame"]', '[]', '["bagel","bagels","bakery"]',
   '3671', 'Bagel, plain (with onion, poppy seed and/or sesame seed)', 264.0, 10.56, 1.32, 52.38, 8.43, 1.6, 422.0),

  -- Recipe: wheat flour, sugar, blueberries, whole eggs, milk, canola oil; contains wheat, gluten sources, eggs, milk.
  ('muffins-blueberry', 'Maple Ridge Blueberry Muffins, 6 pack', 'Blueberry Muffins', 'Maple Ridge', 'Bakery', '450 g', 549, 'each', '$1.22 per 100 g', 0,
   'bread-whole-wheat.jpg', '["wheat","gluten sources","eggs","milk"]', '["high in sugar"]', '["muffin","muffins","pastry"]',
   '3916', 'Muffin, blueberry, commercial', 375.0, 4.49, 16.07, 53.0, 31.47, 1.1, 336.0),

  -- Recipe: wild sockeye salmon and salt; contains fish.
  ('salmon-sockeye-canned', 'Lakeview Wild Sockeye Salmon, 213 g', 'Wild Sockeye Salmon', 'Lakeview', 'Meat and fish', '213 g', 499, 'each', '$2.34 per 100 g', 50,
   'tofu-firm.jpg', '["fish"]', '[]', '["salmon","sockeye","fish","canned","seafood"]',
   '3223', 'Fish, salmon, sockeye (red), canned, drained solids, salted', 167.0, 23.59, 7.39, 0.0, 0.0, 0.0, 408.0),

  -- Recipe: boneless skinless chicken breast fillets; no priority allergens.
  ('chicken-breast', 'Sunny Farm Boneless Chicken Breast, 600 g', 'Boneless Chicken Breast', 'Sunny Farm', 'Meat and fish', '600 g', 1199, 'each', '$2.00 per 100 g', 150,
   'eggs-large.jpg', '[]', '[]', '["chicken","breast","poultry","meat"]',
   '841', 'Chicken, broiler, breast, skinless, boneless, meat, raw', 120.0, 22.5, 2.62, 0.0, 0.0, 0.0, 45.0),

  -- Recipe: peeled white shrimp and salt; contains crustaceans and molluscs.
  ('shrimp-frozen', 'Lakeview Frozen Peeled Shrimp, 340 g', 'Frozen Peeled Shrimp', 'Lakeview', 'Frozen', '340 g', 999, 'each', '$2.94 per 100 g', 100,
   'tofu-firm.jpg', '["crustaceans and molluscs"]', '["high in sodium"]', '["shrimp","prawns","shellfish","seafood","frozen"]',
   '3211', 'Crustaceans, shrimp, mixed species, raw', 71.0, 13.61, 1.01, 0.91, 0.0, 0.0, 566.0),

  -- Recipe: frozen green sweet peas; no priority allergens.
  ('peas-frozen', 'Green Valley Frozen Sweet Peas, 750 g', 'Frozen Sweet Peas', 'Green Valley', 'Frozen', '750 g', 349, 'each', '$0.47 per 100 g', 0,
   'tofu-firm.jpg', '[]', '[]', '["peas","pea","frozen"]',
   '2151', 'Peas, green, frozen, unprepared', 77.0, 5.22, 0.4, 13.62, 5.0, 4.5, 108.0),

  -- Recipe: unsweetened frozen wild blueberries; no priority allergens.
  ('blueberries-frozen', 'Sunny Farm Frozen Wild Blueberries, 600 g', 'Frozen Wild Blueberries', 'Sunny Farm', 'Frozen', '600 g', 649, 'each', '$1.08 per 100 g', 0,
   'tomato-cherry.jpg', '[]', '[]', '["blueberries","berries","berry","frozen"]',
   '1706', 'Blueberry, frozen, unsweetened', 51.0, 0.42, 0.64, 12.17, 8.45, 3.2, 1.0),

  -- Recipe: roasted ground sesame seeds; contains sesame.
  ('tahini-sesame', 'Green Valley Roasted Sesame Tahini, 454 g', 'Roasted Sesame Tahini', 'Green Valley', 'Pantry', '454 g', 649, 'each', '$1.43 per 100 g', 0,
   'peanut-butter.jpg', '["sesame"]', '[]', '["tahini","sesame","paste"]',
   '2593', 'Seeds, sesame butter, tahini, roasted and toasted kernels', 595.0, 17.0, 53.76, 21.19, 0.49, 9.3, 115.0),

  -- Recipe: mustard seeds, vinegar, water, salt; contains mustard.
  ('mustard-dijon', 'Maple Ridge Classic Dijon Mustard, 375 mL', 'Classic Dijon Mustard', 'Maple Ridge', 'Pantry', '375 mL', 379, 'each', '$1.01 per 100 mL', 0,
   'peanut-butter.jpg', '["mustard"]', '[]', '["mustard","dijon","condiment"]',
   '192', 'Spices, mustard seed, yellow', 508.0, 26.08, 36.24, 28.09, 6.79, 12.2, 13.0),

  -- Recipe: durum wheat semolina, water, whole eggs; contains wheat, gluten sources, eggs.
  ('pasta-fresh', 'Maple Ridge Fresh Egg Pasta, 350 g', 'Fresh Egg Pasta', 'Maple Ridge', 'Pantry', '350 g', 429, 'each', '$1.23 per 100 g', 0,
   'bread-whole-wheat.jpg', '["wheat","gluten sources","eggs"]', '[]', '["pasta","noodles","spaghetti"]',
   '4502', 'Pasta, fresh-refrigerated, plain, as purchased', 288.0, 11.31, 2.3, 54.73, NULL, 2.4, 26.0),

  -- Recipe: dried apricots and sulfur dioxide for color retention; contains sulfites.
  ('apricots-dried', 'Sunny Farm Dried Apricots, 350 g', 'Dried Apricots', 'Sunny Farm', 'Snacks', '350 g', 579, 'each', '$1.65 per 100 g', 0,
   'granola-honey-almond.jpg', '["sulfites"]', '["high in sugar"]', '["apricot","apricots","dried","snack"]',
   '1507', 'Apricot, dried, sulphured, uncooked', 241.0, 3.39, 0.51, 62.64, 53.44, 7.3, 10.0),

  -- Recipe: enriched wheat flour, vegetable oil, salt, baking soda; contains wheat, gluten sources.
  ('crackers-soda', 'Maple Ridge Crisp Soda Crackers, 450 g', 'Crisp Soda Crackers', 'Maple Ridge', 'Snacks', '450 g', 369, 'each', '$0.82 per 100 g', 0,
   'granola-honey-almond.jpg', '["wheat","gluten sources"]', '["high in sodium"]', '["crackers","cracker","saltine","soda","snack"]',
   '3872', 'Cracker, saltine (also oyster, soda, soup)', 418.0, 9.46, 8.64, 74.05, 1.29, 2.8, 941.0),

  -- Recipe: shelled walnut halves and pieces; contains tree nuts.
  ('walnuts-shelled', 'Maple Ridge Shelled Walnuts, 200 g', 'Shelled Walnuts', 'Maple Ridge', 'Snacks', '200 g', 629, 'each', '$3.15 per 100 g', 0,
   'granola-honey-almond.jpg', '["tree nuts"]', '[]', '["walnut","walnuts","nuts","snack"]',
   '2590', 'Nuts, walnuts, English or Persian, dried', 655.0, 15.23, 65.21, 13.71, 2.61, 6.7, 2.0);

-- 6 new coupons expiring between 2027-02-01 and 2027-03-31 (Requirement 11.7).
INSERT INTO coupons (product_id, amount_cents, expires_on) VALUES
  ('spinach-baby', 50, '2027-02-28'),
  ('yogurt-plain', 75, '2027-03-15'),
  ('bagels-plain', 50, '2027-02-28'),
  ('salmon-sockeye-canned', 50, '2027-03-31'),
  ('chicken-breast', 150, '2027-03-31'),
  ('shrimp-frozen', 100, '2027-02-28');
