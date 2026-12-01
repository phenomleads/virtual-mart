-- Extend all 12 coupons into April 2027 (user, 2026-11-30), so they stay active through judging
-- (ends 2027-01-29) and after. Order of end dates kept: January -> April 15, February -> April 22,
-- March 15 -> April 26, March 31 -> April 30. Updates only expires_on; amounts and products unchanged.
UPDATE coupons SET expires_on = '2027-04-15' WHERE expires_on = '2027-01-31';
UPDATE coupons SET expires_on = '2027-04-22' WHERE expires_on = '2027-02-28';
UPDATE coupons SET expires_on = '2027-04-26' WHERE expires_on = '2027-03-15';
UPDATE coupons SET expires_on = '2027-04-30' WHERE expires_on = '2027-03-31';
