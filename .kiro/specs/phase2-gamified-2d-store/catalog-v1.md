# Catalog v1: first 10 products (task 3.1, for user review)

The 10 phase 1 products, with the new phase 2 fields. Ids stay the same, so saved carts keep working. Brands, recipes and prices are fictional. Nutrition comes from the Canadian Nutrient File (already in D1). Allergens use Health Canada's names (priority food allergens, plus gluten sources and added sulfites, checked 2026-11-07).

| # | Id | Name | Brand | Category | Size | Price | Unit price | Coupon (expires) | Contains |
|---|----|------|-------|----------|------|-------|------------|------------------|----------|
| 1 | tomato-roma | Roma Tomatoes | Sunny Farm | Produce | per pound | $3.49 /lb | $0.77 per 100 g | Save $0.50 (Jan 31, 2027) | none |
| 2 | tomato-cherry | Cherry Tomatoes | Sunny Farm | Produce | 340 g | $4.99 | $1.47 per 100 g | - | none |
| 3 | milk-2 | 2% Milk | Lakeview | Dairy | 4 L | $6.49 | $0.16 per 100 ml | Save $0.75 (Feb 28, 2027) | milk |
| 4 | cheddar-old | Old Cheddar Cheese | Lakeview | Dairy | 400 g | $7.99 | $2.00 per 100 g | - | milk |
| 5 | eggs-large | Large Eggs | Maple Ridge | Dairy and eggs | 12 eggs | $4.29 | $0.36 per egg | Save $0.30 (Jan 31, 2027) | eggs |
| 6 | bread-whole-wheat | Whole Wheat Bread | Maple Ridge | Bakery | 675 g | $3.79 | $0.56 per 100 g | Save $0.50 (Mar 31, 2027) | wheat; gluten sources (wheat) |
| 7 | peanut-butter | Smooth Peanut Butter | Maple Ridge | Pantry | 1 kg | $5.99 | $0.60 per 100 g | - | peanuts |
| 8 | granola-honey-almond | Honey Almond Granola | Maple Ridge | Pantry | 500 g | $5.99 | $1.20 per 100 g | Save $1.00 (Feb 28, 2027) | tree nuts (almonds), wheat; gluten sources (oats, wheat) |
| 9 | tofu-firm | Firm Tofu | Green Valley | Produce | 454 g | $3.29 | $0.72 per 100 g | - | soy |
| 10 | rice-beverage | Rice Beverage | Lakeview | Dairy alternatives | 1.89 L | $4.49 | $0.24 per 100 ml | Save $0.50 (Jan 31, 2027) | none |

Notes:
- 6 of 10 have a coupon, so the Coupons list has something to show.
- Granola keeps its "high in sugar" label warning from phase 1.
- Pictures: one FLUX.1 schnell image per product (10 images, about $0.01 in total).

Questions for the user:
1. Keep these 10, or swap some for items that make a better demo (for example canned tomatoes and tomato soup, so "tomatoes" shows more kinds, like in the mock)?
2. Are the coupons and expiry dates fine?
