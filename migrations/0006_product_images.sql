-- Phase 3 catalog images: wire each of the 20 expansion products from 0005_catalog_expand.sql
-- to its own dedicated 512x512 FLUX.1 schnell product image in public/products/*.jpg.
-- Leaves the 10 original Phase 2 products untouched.

UPDATE products SET image = 'banana-bunch.jpg' WHERE id = 'banana-bunch';
UPDATE products SET image = 'apple-gala.jpg' WHERE id = 'apple-gala';
UPDATE products SET image = 'carrots-bag.jpg' WHERE id = 'carrots-bag';
UPDATE products SET image = 'spinach-baby.jpg' WHERE id = 'spinach-baby';
UPDATE products SET image = 'sour-cream.jpg' WHERE id = 'sour-cream';
UPDATE products SET image = 'yogurt-plain.jpg' WHERE id = 'yogurt-plain';
UPDATE products SET image = 'soy-drink.jpg' WHERE id = 'soy-drink';
UPDATE products SET image = 'bagels-plain.jpg' WHERE id = 'bagels-plain';
UPDATE products SET image = 'muffins-blueberry.jpg' WHERE id = 'muffins-blueberry';
UPDATE products SET image = 'salmon-sockeye-canned.jpg' WHERE id = 'salmon-sockeye-canned';
UPDATE products SET image = 'chicken-breast.jpg' WHERE id = 'chicken-breast';
UPDATE products SET image = 'shrimp-frozen.jpg' WHERE id = 'shrimp-frozen';
UPDATE products SET image = 'peas-frozen.jpg' WHERE id = 'peas-frozen';
UPDATE products SET image = 'blueberries-frozen.jpg' WHERE id = 'blueberries-frozen';
UPDATE products SET image = 'tahini-sesame.jpg' WHERE id = 'tahini-sesame';
UPDATE products SET image = 'mustard-dijon.jpg' WHERE id = 'mustard-dijon';
UPDATE products SET image = 'pasta-fresh.jpg' WHERE id = 'pasta-fresh';
UPDATE products SET image = 'apricots-dried.jpg' WHERE id = 'apricots-dried';
UPDATE products SET image = 'crackers-soda.jpg' WHERE id = 'crackers-soda';
UPDATE products SET image = 'walnuts-shelled.jpg' WHERE id = 'walnuts-shelled';
