-- Eval 2026-11-06: "add milk" matched the rice beverage through its keyword "rice milk" and became an
-- ambiguous choice. Keywords are single words; "milk" belongs only to dairy milk.
UPDATE products SET keywords = '["rice","beverage","drink","dairy-free"]' WHERE id = 'rice-beverage';
