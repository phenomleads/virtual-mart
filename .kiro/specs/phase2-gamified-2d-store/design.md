# Design Document: Phase 2, gamified 2D store

## Overview

Phase 2 replaces the phase 1 store page with one gamified 2D store for everyone (requirements 1-12, PRD01 D70-D83). The engine does not change: ShopperAgent (one Durable Object per username) runs the store assistant and owns the cart; the Registry (one Durable Object) holds shared lists; D1 holds read-only shop data; the Block party runs on RealtimeKit. What is new:

- a Stage of 1920x1080 that scales to fit the window, with three columns (Talk, Products, Cart);
- a larger catalog (about 50 products) with FLUX.1 schnell pictures, coupons in D1, Health Canada allergens;
- cart buttons, a Checkout screen, "Your orders", and Group deliveries that neighbors join to share a $10.00 fee.

Main ideas:
1. Text is the content; pictures decorate. Every fact a sighted shopper sees is text a screen reader reads in order.
2. Money is computed in one pure module (`src/shared/pricing.ts`), never by the model and never in React components.
3. Nothing new keeps a Durable Object awake: no timers, no alarms, no polling. Group deliveries expire by date, checked when someone reads them.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    Stage[Stage 1920x1080 scaled] --> Talk[Talk panel: tabs Store assistant / Block party]
    Stage --> Products[Product panel]
    Stage --> Cart[Cart panel]
    Checkout[Checkout screen]
  end
  subgraph Worker
    API[Hono /api]
  end
  SA[ShopperAgent DO: cart, allergies, orders]
  REG[Registry DO: usernames, tabs, group deliveries]
  D1[(D1: products, nutrition, coupons)]
  RTK[RealtimeKit: Block party]
  Talk <-->|WebSocket voice + vm_* messages| SA
  Cart -->|cart_set over the same socket| SA
  Checkout -->|place_order over the same socket| SA
  SA --> D1
  SA -->|join / leave group RPC| REG
  API --> REG
  Talk <--> RTK
```

Cart, checkout and order messages travel over the store socket that already exists (no new connection). Group delivery lists are read with one HTTP call when the Checkout screen opens or the shopper asks; there is no live feed.

## Components

### Stage and scaling (Requirement 2)

- `Stage.tsx` renders one `div` of exactly 1920x1080 CSS pixels and scales it with `transform: scale(s)`, `s = min(innerWidth / 1920, innerHeight / 1080)`, centered; the leftover space is the letterbox color from tokens.css.
- `s` is recomputed on the `resize` event (no timer). The transform keeps the DOM, so screen readers, Tab order and text selection are unchanged (2.4).
- Font sizes are set for the smallest common laptop: at 1366x768, `s` = 0.71, so body text is designed at 26 px (shows as 18.5 px) and headings at 40 px.
- Browser zoom is not handled specially (D74, user).

Layout inside the Stage (columns 30% / 40% / 30%):

| Column | Content | Heading |
|--------|---------|---------|
| Left: Talk panel | Tabs "Store assistant" and "Block party" (ARIA tabs); conversation or Block party log; stage line; "Hold F" and "Hold J" hints | "Talk" |
| Middle: Product panel | "Your search: tomatoes" or "Coupons"; up to 6 Product cards; "6 of 9 shown" and a "Show more" button | the search heading |
| Right: Cart panel | Cart lines with + / - / Remove; subtotal, savings, total; "Read my cart aloud"; "Go to checkout"; "Your orders" link | "Your cart" |

Holding F selects the Store assistant tab; holding J selects the Block party tab (3.2). The tab change itself is not announced (phase 1 quiet rule 12.5).

### Product card (Requirement 4)

Order inside each card is the reading order:

1. allergy warning for this shopper, if any ("Warning: contains milk, which you told me you are allergic to");
2. name and brand (heading level 3);
3. size, price, unit price;
4. coupon: "Coupon: save $0.50, ends January 31, 2027" and "Price with coupon: $2.99";
5. "Contains: milk, wheat" (Health Canada names) or "No priority allergens listed";
6. picture (`alt=""`, `loading="lazy"`), shown on the left of the text;
7. "Add to cart" button, named "Add 1 Roma Tomatoes to cart".

States use text and shape as well as color: the coupon has a tag icon and the word "Coupon"; the warning has a triangle and the word "Warning".

### Pricing module (`src/shared/pricing.ts`, Requirements 6, 7, 8)

Pure functions, used by the server (truth) and the browser (display):

- `unitPrice(product, coupon, today)`: price minus the coupon if `today <= coupon.expires_on`, never below 0;
- `cartTotals(lines, catalog, coupons, today)`: per line quantity x price, savings, subtotal, total;
- `shareFee(feeCents, members)`: splits $10.00 into whole cents that add up exactly (for 3 members: 334, 333, 333).

Dates are compared as `YYYY-MM-DD` strings in America/Toronto time.

### Catalog data (D1, Requirements 5, 6, 10)

New migration `0004_catalog_phase2.sql`:

- `products`: about 50 rows (categories: produce, dairy, bakery, pantry, canned, frozen, drinks, snacks). New columns: `category`, `size_text` ("450 g"), `image` (file name), `allergen_source` ("recipe: fictional; list: Health Canada priority allergens").
- `allergens` column holds only Health Canada names. Priority food allergens (checked 2026-11-07, canada.ca "A priority food allergen" and the allergen labelling Q&A): peanuts, tree nuts, sesame seeds, milk, eggs, fish, crustaceans and molluscs, soy, wheat or triticale, mustard. Labels must also declare gluten sources (barley, oats, rye, triticale, wheat) and added sulfites, so those two are stored too. Shown in American spelling ("sulfites", D83) with the source named.
- `coupons`: `product_id`, `amount_cents`, `expires_on` (fixed dates in 2027, past the end of judging). The old `products.coupon_cents` column is no longer read.
- Nutrition from the Canadian Nutrient File, as in phase 1 (`scripts/cnf/build-nutrition-sql.py` gets the new product list).

The existing 10 products keep their ids, so saved carts stay valid.

### Product pictures (Requirement 10)

- `scripts/art/gen-products.mjs` calls FLUX.1 schnell on Workers AI (REST, existing token) once per product with a fixed style ("realistic product photo for a grocery game, single item centered, soft studio light, plain dark slate background, no text, no logo").
- Output 1024x1024 JPEG is resized to 512x512 with macOS `sips` (a dev tool, not shipped) and saved as `public/products/<id>.jpg` (served as static assets).
- `assets/products/manifest.json` records per image: model, prompt, date, licence (Apache-2.0 model). Evidence row per batch.
- Package text (brand, name) is drawn by the Product card in HTML, never in the image.
- Cost: about $0.0011 per image; 50 products with retries under $0.20.

### Store assistant changes

- New read-only tool `list_coupons` (current coupons with product and expiry); the reply speaks at most 3 and sends all to the Product panel (6.4).
- `vm_turn.shown` may carry up to 12 products (the panel shows 6 at a time, 4.6); speech still says at most 3.
- The `Allergen` type grows from the phase 1 six (milk, wheat, peanut, tree nuts, egg, soy) to the Health Canada list. The allergy question, the classify schema and saved allergy lists are updated; old saved values map to the new names (egg to eggs, peanut to peanuts, wheat to wheat and triticale).
- New pending kind `place_order` (with the delivery choice and total): "Place your order for $23.40, paid on delivery? Say yes or no." Code writes the question and applies it after a yes (ADR002, 8.7).

### Cart messages (Requirement 7)

New client message on the store socket, validated with zod on the server:

- `{ type: "cart_set", productId, quantity }` with quantity 0-20 (MAX_QUANTITY). The server applies it through the phase 1 Cart_Reducer, saves state and replies with `vm_state` and one `vm_status` line ("Roma Tomatoes: 2. Cart: 3 items, $11.20"). The browser announces that line once.
- Clicks change the cart at once (P2-Q2): the click is the keyed confirmation; voice changes keep yes/no.

### Checkout screen and orders (Requirement 8)

- Checkout is a screen inside the store page (built 2026-11-07), not a separate route: it takes the middle and right columns, the Talk panel stays on the left so F, J and the microphone buttons keep working, and the store socket stays open. Focus moves to its heading.
- Sections: "Your items" (with + / - / Remove), "Delivery" (alone $10.00, or a Group delivery), "Payment" (Pay on delivery, or Fictional card), "Total", "Place my order".
- Fictional card: one choice "Demo card ending 4242"; no number field, nothing is stored.
- `{ type: "place_order", delivery: "alone" | { groupId }, payment: "on_delivery" | "fictional_card" }`: ShopperAgent recomputes totals with `pricing.ts`, stores the order in its SQLite (`orders` table, kept 30 days like the cart), empties the cart, replies with `vm_order` (order number, total, delivery). The page shows and speaks the confirmation.
- "Your orders" lists orders from the last 30 days, newest first.

### Group delivery (Requirement 9)

Stored in the Registry Durable Object (shared by all shoppers, already sleeps between calls):

- table `groups(id, opened_by, opened_at, closes_at)` and `group_members(group_id, username, joined_at)`;
- `openGroup(username, now)`, `joinGroup(id, username, now)`, `leaveGroup(id, username, now)`, `openGroups(now)`;
- a group is open while `now < closes_at` (30 minutes after opening) and it has fewer than 10 members. Expiry is checked when the table is read; no alarm (Requirement 12.2). Old rows are deleted on the next call, like failed logins.
- Each shopper's share is `shareFee(1000, members)` by join order (first members take the leftover cents), computed when the order is placed and again whenever "Your orders" is opened, so a neighbor joining or leaving shows at once. Leaving a group before it closes gives that order its own $10.00 delivery.
- If a member leaves before the group closes, the share is recomputed for the rest (9.4).
- Block party notice (9.3): the browser of the shopper who opens or joins a group sends a RealtimeKit broadcast message to the room (`meeting.participants.broadcastMessage`, Core SDK; to verify in the docs before building). Shoppers in the room see "Joan started a group delivery: $10.00 shared, 1 of 10" in the Block party log. Shoppers not in the room see open groups on the Checkout screen.

### Addendum A design: neighborhood rooms and dashboard (built 2026-11-09, requirements Addendum A)

Replaces the group delivery design above (its Registry tables `groups` and `group_members` are no longer used and are left in place).

- Rules in one pure module, `src/shared/rooms.ts`: the 4 rooms, `ROOM_MAX_PEOPLE` 5, `ROOM_LAST_CALL_MS` 10 minutes, `roomEndsAt(start)` (1 hour, rounded down to the minute), `roomStatus(key, endsAt, people, now)` (open, full, last call, reopen time), `minutesLeftText`.
- Registry tables: `room_hours(id, room, started_at, ends_at)`, `room_members(hour_id, username, joined_at, left_at, order_id, order_items, order_items_cents, checked_out_at)`, `room_log(hour_id, at, username, text)`. Methods: `roomsOverview`, `enterRoom` (starts the hour if the room is empty; refuses full, last call, or already checked out elsewhere; leaves the caller's other room), `leaveRoom` (only before checkout), `roomDetail` (members, their orders, share now, log), `checkoutInRoom`, `hourShares`, `appendRoomLine`. No alarms: every answer is worked out from the time of the call; rows are deleted on later calls (log after 1 day, hours and members after 30 days). The Registry handles one call at a time, so two shoppers cannot take the last place together (tested with 8 at once).
- Fee: `shareFee(1000, orders)` by checkout order, read again whenever orders are shown; final when the hour ends.
- Voice chat: one RealtimeKit meeting per room (`RTK_ROOM_MEETINGS`). `POST /api/room/token` only for a shopper with a place; `ShopperAgent.joinRoom(key, endsAt)` keeps one participant id per room and sets one alarm at the room's end (cost cap, replaces the 20-minute alarm); `roomChanged` kicks at once when the shopper leaves or moves.
- Worker routes (all behind the session check): `GET /api/rooms`, `GET /api/rooms/mine`, `POST /api/rooms/enter`, `POST /api/rooms/leave`, `POST /api/room/token`, `POST /api/room/leave`, `GET /api/orders`, `GET` and `POST /api/profile`.
- One tab per username: `ShopperAgent.onConnect` sends `vm_refused` `other_tab` to older connections and closes them with code 4004; the old page pauses on either signal and does not reconnect by itself (a key press takes the store back). `admitTab` lets the shopper's own tab in; others count against 20.
- Shared room log: the page sends `room_line` (its own final transcript lines, matched by `customParticipantId`) on the store socket; ShopperAgent passes it to the Registry with its own name. `RoomController.loadLog` merges server lines with heard lines (same speaker and text = one line), sorted by time.
- Browser timers (all one-shot through the TimerRegistry, capped by the room's end): store page minute clock and room-end notice; dashboard minute clock and reopen notice. Cleared on pause, hidden tab and page close.
- Dashboard: `src/client/routes/dashboard.tsx` with `DashboardModel` (snapshot for React, its own Status_Announcer). Login goes there; New order goes to `/`, which sends the tab through setup when needed.

### Your orders, retention

Orders live in the ShopperAgent's SQLite and follow the phase 1 30-day rule (deleted with cart and allergies after 30 days without a visit).

## Accessibility checklist for phase 2

| Item | How |
|------|-----|
| Reading order | Talk, then Products, then Cart; each column a `section` with a heading |
| Tabs | ARIA tabs pattern; arrow keys move between tabs |
| Status | Only StatusAnnouncer speaks; one line per cart change, quiet while F or J is held |
| Pictures | `alt=""`; facts are in text |
| Contrast | All new color pairs declared in tokens.css with `contrast:` comments |
| Motion | Card hover and "added" animations only under `prefers-reduced-motion: no-preference` |
| Keys | Only F and J are global; nothing else (number and letter shortcuts collide with VoiceOver and NVDA quick navigation) |

## Correctness properties (fast-check, unit project)

1. **Coupon pricing:** for any product, coupon and date, the unit price is the price minus the coupon before or on the expiry date, the price after it, and never negative.
2. **Fee split:** for any fee and 1-10 members, the shares are whole cents, differ by at most 1 cent, and add up exactly to the fee.
3. **Stage fit:** for any window size, the scaled Stage fits inside the window and keeps 16:9 (width/height = 16/9 within rounding).
4. **Cart buttons:** for any sequence of `cart_set` messages, the cart has no line with quantity 0, none above 20, and no unknown product.
5. **Order total:** the order total equals the cart total from `pricing.ts` plus the delivery share, for any cart and group size.
6. **Group expiry:** for any sequence of open, join and leave events with times, no open group is older than 30 minutes or has more than 10 members.

## Error handling

| Error | Shown and spoken | Next step |
|-------|------------------|-----------|
| Group full or closed | That group delivery is full or closed. | Choose another, or deliver alone. |
| Cart changed during checkout (other tab) | Your cart changed in another tab. Please check it again. | List refreshes |
| Coupon expired since adding | The coupon on Roma Tomatoes has ended. | Total updates |
| Picture missing | (nothing spoken; card shows a plain tile) | - |

## Risks and checks before building

- `broadcastMessage`: confirmed (realtimekit/collaboration/message-broadcast.mdx: `participants.broadcastMessage(type, payload, target?)`; limit 5 calls a second, platform/limits.mdx).
- Health Canada priority allergen list: confirm the current list and wording before writing data (task 1).
- Text at 1366x768 after scaling: check with the a11y-reviewer and Lighthouse on the smallest laptop size.
- FLUX.1 schnell sometimes ignores "no text": every picture is checked by eye; retries are cheap.

## Out of scope (later)

- 3D store mode (phase 3, our GLB models plus Kenney).
- Delivery addresses, distance and real delivery cost (PRD01, future).
- Real payment.
