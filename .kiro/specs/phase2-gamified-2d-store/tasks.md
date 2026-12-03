# Implementation Plan: Phase 2, gamified 2D store

Each task cites the requirements it covers. Test online, not on localhost (user). After every deploy: check-live, then the post-deploy duration check. Keep PRD01, ADRs, specs and .kiro/evidence in sync in the same step.

- [x] 1. Checks before building (design "Risks")
  - [x] 1.1 Confirm the current Health Canada priority food allergen list and its wording from Health Canada's own page; record the source and date in .kiro/evidence; fix the list in design.md if it differs
    - _Requirements: 5.1, 5.2_
  - [x] 1.2 Confirm in ext-docs that the RealtimeKit Core SDK can broadcast a message to everyone in the meeting (name, payload size, rate limits); record the result; if not possible, propose an alternative to the user
    - _Requirements: 9.3_

- [ ] 2. Pricing module
  - [ ] 2.1 `src/shared/pricing.ts`: unit price with coupon by date (America/Toronto), cart totals with savings, fee split in whole cents
    - _Requirements: 6.2, 6.6, 7.1, 9.2_
  - [ ] 2.2 Property tests: coupon pricing (Property 1), fee split (Property 2), order total (Property 5)
    - _Requirements: 6.2, 9.2, 8.2_

- [ ] 3. Catalog and coupons in D1
  - [x] 3.1 (first 10 products, catalog-v1.md, approved by the user 2026-11-07; about 50 later) Product list of about 50 items in 8 categories with fictional brands, sizes, prices, keywords, Health Canada allergens with source; keep the 10 phase 1 ids; review the list with the user before writing SQL
    - _Requirements: 5.1-5.4, 10.3_
  - [x] 3.2 (10 products; written and tested, not yet applied to the live database) Migration 0004: new product columns, coupons table (fixed 2027 expiry dates), new products; CNF nutrition for the new products (scripts/cnf)
    - _Requirements: 6.1, 10.3_
  - [x] 3.3 (live eval 10/10 after deploy 075c1403) Allergen type and data migration: Health Canada names; map saved allergy lists (egg to eggs, peanut to peanuts, wheat to wheat and triticale); update the allergy question and classify schema; eval re-run online
    - _Requirements: 5.1, 4.5_

- [ ] 4. Product pictures
  - [x] 4.1 `scripts/art/gen-products.mjs`: FLUX.1 schnell per product, no text, resized to 512 px with sips, into public/products/; manifest with model, prompt, date and licence
    - _Requirements: 10.1, 10.2, 10.4_
  - [x] 4.2 (10 products) Generate all pictures; user reviews them; regenerate rejects; evidence row with count and cost
    - _Requirements: 10.1, 10.2_

- [x] 5. HTML mock for the user (before app code)
  - [x] 5.1 Static mock of the Stage with the three columns, real pictures and real data for "tomatoes"; shown as an artifact; user approves layout, sizes and colors
    - _Requirements: 2, 3, 4, 7_

- [x] 6. Stage and three columns (deploy 629645f4, 2026-11-07; Go to checkout and Your orders come with task 7)
  - [x] 6.1 `Stage.tsx`: 1920x1080 scaled with transform, letterbox color from tokens; property test for fit and 16:9 (Property 3)
    - _Requirements: 2.1-2.4_
  - [x] 6.2 Talk panel with ARIA tabs (Store assistant, Block party); F and J select their tab without announcing it; hints always shown
    - _Requirements: 3.1-3.5_
  - [x] 6.3 Product panel and Product card (reading order from design.md); 6 at a time, "6 of N shown", Show more; allergy warning first; Coupons button and Coupon list
    - _Requirements: 4.1-4.7, 6.3-6.5_
  - [x] 6.4 Store assistant: `list_coupons` tool, up to 12 products in `vm_turn.shown`, still 3 spoken
    - _Requirements: 4.7, 6.4_
  - [x] 6.5 Cart panel with + / - / Remove, totals and savings, Read my cart aloud, Go to checkout, Your orders; `cart_set` message through the Cart_Reducer with one status line; property test (Property 4)
    - _Requirements: 7.1-7.5_
  - [x] 6.6 New color pairs in tokens.css with contrast comments; motion only with prefers-reduced-motion: no-preference
    - _Requirements: 1.3, 11.4_

- [x] 7. Checkout, orders and group delivery (deploy 7fd7c372, 2026-11-07)
  - [x] 7.1 `/checkout` route: items, delivery, payment (Pay on delivery, Demo card ending 4242), total, Place my order; focus on h1
    - _Requirements: 8.1-8.5_
  - [x] 7.2 `place_order` message and `orders` table in ShopperAgent (30 days); confirmation shown and spoken; Your orders list
    - _Requirements: 8.6_
  - [x] 7.3 Voice: `place_order` pending question written by code, applied after yes
    - _Requirements: 8.7_
  - [x] 7.4 Registry: groups and members tables, open, join, leave, list; expiry by date, no alarm; property test (Property 6)
    - _Requirements: 9.1, 9.2, 9.4, 12.2_
  - [x] 7.5 Block party notice when a group opens, gains or loses a member (method from task 1.2)
    - _Requirements: 9.3_

- [ ] 8. Checkpoint: verify, deploy, online tests
  - [x] 8.1 (verify, own cost review of all timers, deploy, check-live, post-deploy duration, shutdown re-test with the server cap fix; the custom agents are for the user to run) `pnpm run verify`; cost-auditor and a11y-reviewer agents; deploy; check-live; post-deploy duration check
    - _Requirements: 11.1, 12.1_
  - [x] 8.2 (axe-core instead of Lighthouse MCP, D68: 0 violations on 7 screens; Playwright keyboard runs store-ui 13/13, checkout 9/9) Lighthouse accessibility 100 on Store and Checkout screens (Chrome DevTools MCP, then turn it off, D68); Playwright keyboard run of search, add, checkout
    - _Requirements: 11.2_
  - [ ] 8.3 (checklist written: e2e-checklist.md; waiting for the user's run) Phase 2 checklist for the user (VoiceOver on macOS, NVDA on Windows, two laptops for group delivery)
    - _Requirements: 11.3_

- [x] 10. Addendum A: four neighborhood rooms replace open group deliveries (PRD01 D90), dashboard (D92); family viewers later (D91) (deploys 7d4a4f6d to 429dd6a5, 2026-11-09)
  - [x] 10.1 `src/shared/rooms.ts` rules and property tests (room status, minute-rounded end)
    - _Requirements: Addendum A 2-4, 24_
  - [x] 10.2 Registry rooms: places, last call, leave, checkout in a room, shares, shared log; worker tests incl. 8 shoppers at once and the Property (never past the hour or over 5; each hour splits exactly $10.00)
    - _Requirements: Addendum A 3-8, 11-13, 22, 26_
  - [x] 10.3 Voice per room: meeting map, token only with a place, cap alarm at the room's end, kick on leave or move
    - _Requirements: Addendum A 1, 20, 27_
  - [x] 10.4 ShopperAgent: room or alone orders, voice checkout in a room, order status (waiting, on its way, delivered), one tab per username, room_line, dashboard RPCs
    - _Requirements: Addendum A 5-7, 9-10, 16, 22, 25_
  - [x] 10.5 Store page: Block party tab with room clock and members' orders, "Choose a room first", checkout with the room share, room-end notice, other-tab pause, shared log merge
    - _Requirements: Addendum A 2, 8, 14, 15, 17, 22_
  - [x] 10.6 Dashboard: rooms with Enter / Move / Leave and reopen notice, orders, allergies, New order; login goes there
    - _Requirements: Addendum A 17, 18, 23_
  - [x] 10.7 Online: store-ui 15/15, checkout with two shoppers in one room 19/19 (shares, members' orders, live transcription to the shared log, one tab), room limits on one room, axe-core 0 violations on 8 screens, eval 11/11, server cap alarm at the room's end fired on time (nocaps; the server's 31-minute idle backstop had already ended the voice visit)
    - _Requirements: Addendum A 19_
  - [x] 10.9 Allergies always current (D94): no write-back over a dashboard change, history reset after a change, waiting cart question re-asked, spoken read-back and change in code (classifyAllergyChange), allergy claim guard; dashboard on the Stage in the store's look; top-left Dashboard back button. Live eval 14/14 three times after the deploy settled, store-ui 15/15, checkout 19/19, axe-core 0 violations (deploy 9a39a8fc)
  - [ ] 10.8 User run of the checklist (e2e-checklist.md, sections D and E rewritten for rooms)

- [ ] 9. Final checkpoint: PRD01, ADRs, evidence and both specs up to date; ask the user to review
