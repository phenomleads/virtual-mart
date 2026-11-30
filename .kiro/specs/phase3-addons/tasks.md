# Implementation Plan: Phase 3 add-ons

## Overview

TypeScript 5.9 on the existing stack (Hono Worker, ShopperAgent and Registry Durable Objects, D1, React 19 with TanStack Router, RealtimeKit), plus two Python build scripts and one Node image script. The order keeps the live app working after every task: pure logic first, then server, then UI, then a deploy checkpoint, then the smaller features, then a final checkpoint. No new npm dependencies.

Rules for every task:

- Follow `requirements.md` and `design.md` in this folder; do not change them. If the code cannot follow the design, stop and ask the user.
- Update PRD01 (decisions and checklist) and ADR001 (tech stack and cost rules) in the same step as the code (Requirement 25.1). Make no edits under `.kiro/evidence/` (Requirement 25.3).
- Every new timer goes through the TimerRegistry as a one-shot with a `// cost-cap:` comment (Requirements 21.1 to 21.3).
- Live regions only in `StatusAnnouncer.tsx`, speech only in `speech.ts`, global keys only in `push-to-talk.ts` (Requirement 22.5).
- Property tests use fast-check with at least 100 runs and arbitrary generators (Requirement 23.6), tagged `Feature: phase3-addons, Property N: <title>`.
- Shell: `mise exec node@24 -- <cmd>`, pnpm, secrets loaded with `set -a; . ./.env.local; set +a`. All script and test output goes to `.spike-out/`.

## Tasks

- [x] 0. Licence checks and data prep
  - [x] 0.1 Verify and record the data licences
    - Open the official Statistics Canada page for the 2021 Census forward sortation area boundary file and confirm the licence (expected: Open Government Licence - Canada)
    - Open the official US Census Bureau page for the ZCTA Gazetteer file and confirm its public-domain status
    - Record in PRD01, for each source: the page URL, the licence or status as written on the page, and the check date
    - If either licence differs from the expected one, stop and ask the user before any download
    - _Requirements: 2.8, 2.9, 25.2_
  - [x] 0.2 Download the geo inputs to `.spike-out/geo/`
    - Confirm `.spike-out/` is gitignored, then download the FSA boundary file and the national ZCTA Gazetteer file into `.spike-out/geo/`
    - Note each file name and download date for the Area_Table header
    - If the boundary file is a shapefile that plain Python cannot read, convert it once to GeoJSON with a tool on the Mac and note the tool in PRD01
    - _Requirements: 2.7, 2.8_

- [x] 1. Area codes and geo helpers
  - [x] 1.1 Implement the Code_Normalizer in `src/shared/area-code.ts`
    - `normalizeAreaCode(text)` returns `{ country: "CA", code, fsa }`, `{ country: "US", code, zip }` or `null`, as in the design
    - Export the refusal lines of Requirements 1.4 and 2.6 as constants so the Worker and Dashboard share one spelling
    - No runtime or DOM APIs; named exports only
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
  - [x] 1.2 Write property test P1 in `src/shared/area-code.test.ts` (unit project)
    - **Property 1: Code normalization**
    - Generate arbitrary valid postal codes and spell them in any case, with or without one space or dash, with surrounding spaces; all give the same "A1A 1A1" result
    - Normalizing a result again returns the same result; any ZIP+4 gives its first 5 digits; random strings in neither form give `null`
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 23.1, 23.6**
  - [x] 1.3 Write `scripts/geo/build-area-table.py`
    - Canada: area centroid of the largest ring of each Ontario FSA (first letter K, L, M, N or P) with the shoelace formula, converted to latitude and longitude
    - US: `INTPTLAT` and `INTPTLONG` from the Gazetteer, California ZCTAs only (prefixes 900 to 961)
    - Write `src/shared/area-table.ts` with a header comment naming the script, the date, the source file names, their download dates and licences, and `AREAS: Record<string, [lat, lng, label]>` with 4 decimals
    - _Requirements: 2.3, 2.4, 2.7, 2.8_
  - [x] 1.4 Run the Area_Script and commit the generated `src/shared/area-table.ts`
    - Check the entry counts (about 520 FSAs and about 1,760 ZCTAs) and spot-check M5V and 94103 against a known center
    - The file is only re-created by running the script again
    - _Requirements: 2.3, 2.7_
  - [x] 1.5 Implement `lookupArea(code)` in `src/shared/area-lookup.ts`
    - Looks up the FSA for a Postal_Code and the 5-digit ZCTA for a ZIP_Code; returns `{ lat, lng, label, country }` or `null`
    - A separate module keeps the 70 kB table out of any client import of `area-code.ts`; only the Worker imports `area-lookup.ts`
    - No network call
    - _Requirements: 2.1, 2.2, 2.5, 2.6_
  - [x]* 1.6 Write unit tests for `lookupArea`
    - M5V and 94103 are found; a Quebec FSA (H2X) and a New York ZIP (10001) return `null`
    - _Requirements: 2.1, 2.2, 2.3, 2.6_
  - [x] 1.7 Implement `distanceKm` and `destinationPoint` in `src/shared/geo.ts`
    - Haversine with R = 6371 km; `destinationPoint(a, bearingDeg, km)` returns the point at that bearing and distance
    - _Requirements: 8.4, 8.5_
  - [x] 1.8 Write property test P2 in `src/shared/geo.test.ts` (unit project)
    - **Property 2: Distance and map markers**
    - `distanceKm(a, a)` is 0 and `distanceKm(a, b)` equals `distanceKm(b, a)` for arbitrary points
    - For any center inside the Ontario or California bounding box, the points at bearings 0, 90, 180 and 270 and 10 km are 10 ± 0.1 km from the center
    - **Validates: Requirements 8.4, 8.5, 23.2, 23.6**
  - [x] 1.9 Block hand edits of `src/shared/area-table.ts` in the write guard hook
    - Add a case to `.kiro/hooks/scripts/write-guard.sh` with the message "generated file: run scripts/geo/build-area-table.py"
    - Add `fs_write` and `str_replace` block cases to `.kiro/hooks/scripts/test-hooks.sh` and run it
    - _Requirements: 2.7_

- [x] 2. Private rooms on the server
  - [x] 2.1 Add room types and the room name rule to `src/shared/rooms.ts`
    - `PrivateRoomId`, `AnyRoomId`, `isPrivateRoomId`, `PrivateRoomInfo`, the invite-only view `{ key, invitedOnly: true, creator }`, and `RoomView` and `MyRoom` with `key: AnyRoomId` and `privateRoom`
    - Room name check (trimmed, 3 to 40 characters) and the refusal lines of Requirements 4.3, 4.5, 5.6, 6.3 and 9.4 as shared constants
    - Keep `RoomKey`, `RTK_ROOM_MEETINGS`, `roomStatus` and `roomEndsAt` unchanged; update `rooms.test.ts` for the new types
    - _Requirements: 4.1, 4.3, 5.8, 7.1_
  - [x] 2.2 Add the Registry tables and the create and allow methods in `src/server/registry.ts`
    - Create `private_rooms`, `private_room_allowed` and `user_meetings` as in the design; a private hour is one `room_hours` row with the private id
    - `createPrivateRoom(username, name, area, invitees, meetingId, now)`: refuse an active private room (4.5) or a checked-out place elsewhere (6.3); leave the current room in the same step (6.2); insert the room, its hour ending at `roomEndsAt(now)`, the allowlist (creator plus invitees) and the creator's membership
    - `allowInPrivateRoom(creator, roomId, username, now)`: creator only, open rooms only, valid usernames only; inserts into the allowlist and never touches `room_members`
    - `meetingFor(username)` and `saveMeeting(username, meetingId, now)`; `#forgetOldRooms` deletes private rows older than 30 days and never deletes `user_meetings`
    - No alarm and no timer: the hour end is read from the clock
    - _Requirements: 4.5, 4.6, 4.7, 5.1, 5.3, 5.5, 6.2, 6.3, 7.1, 7.6, 9.3_
  - [x] 2.3 Extend `enterRoom` and `roomsOverview` in `src/server/registry.ts`
    - `enterRoom` refuses a private id unless the caller is on its allowlist, then applies the fixed-room rules (full at 5, Last_Call, checked-out place); distance takes no part
    - `roomsOverview` returns the 4 fixed rooms, the full view of open private rooms the caller may enter, and the invite-only view for other open private rooms
    - Room end keeps the existing fee split and cart rules (`checkoutInRoom`, `hourShares`), with no new rule code
    - _Requirements: 5.6, 5.7, 5.8, 6.1, 6.2, 6.3, 7.2, 7.3, 7.4, 7.5, 8.6_
  - [x] 2.4 Add `createMeeting` and the `meetingId` option to `src/server/realtime.ts`
    - Before coding, grep `ext-docs/cloudflare-docs/src/content/docs/` for the RealtimeKit create-meeting endpoint and body, and compare with `scripts/realtime-setup.mjs`; if they differ, stop and ask the user
    - `createMeeting(cfg, title)` returns the meeting id or throws; one attempt, no retry loop
    - `roomConfig(env, key, meetingId?)` uses the given meeting id instead of the fixed map
    - _Requirements: 9.1, 9.2, 9.4, 21.1_
  - [x] 2.5 Pass the meeting id through `ShopperAgent.joinRoom` in `src/server/shopper-agent.ts`
    - `joinRoom(key, endsAt, meetingId?)` keeps one participant id per room id; moving rooms removes the shopper from the old Room_Meeting at once
    - The cap alarm at room end and `endRoomVisit` stay unchanged; keep or add the `// cost-cap:` comment
    - _Requirements: 6.4, 9.5, 21.1, 21.3_
  - [x] 2.6 Add the Worker routes in `src/server/index.ts`
    - `POST /api/rooms/private` (`{ name, areaCode, invitees }`, at most 4 invitees) and `POST /api/rooms/private/allow` (`{ roomId, username }`), both behind the login check and parsed with zod
    - The create route normalizes and looks up the area code, then calls `meetingFor`; if there is none it calls `createMeeting` then `saveMeeting`; on failure no room is made
    - Answers `{ ok: false, field, message }` with the exact lines of Requirements 1.4, 2.6, 4.3, 4.5, 4.9, 6.3 and 9.4 (more than 4 invitees answers the 4.9 line with `field: "invitees"`)
    - `POST /api/rooms/enter` accepts fixed and private ids; `POST /api/room/token` uses the private meeting id for a private room
    - _Requirements: 1.4, 2.6, 4.2, 4.3, 4.5, 4.9, 5.6, 5.7, 6.3, 9.1, 9.2, 9.4_
  - [x] 2.7 Write worker tests in `test/worker/private-room.test.ts`
    - Create succeeds and the creator is in the room; a second create is refused with the end time; an invitee enters; a non-invitee is refused by a direct API call; allow moves no one; the invite-only view holds only key, `invitedOnly` and creator
    - Meeting reuse on a second room (mocked RealtimeKit fetch); a failed meeting creation makes no room; each route answers 401 without a session
    - _Requirements: 4.5, 4.6, 5.3, 5.6, 5.7, 5.8, 9.1, 9.2, 9.4_
  - [x] 2.8 Write property test P3 in `test/worker/rooms.property.test.ts` (worker project)
    - **Property 3: Room rules over operation sequences**
    - Generate arbitrary sequences of create, allow, enter, move, leave and checkout calls by arbitrary usernames and allowlists, with a moving clock
    - After every step: each username in at most one place; no room above 5 members; a username off the allowlist is never admitted; allow never changes `room_members`; a checked-out place blocks other rooms until its hour ends; each creator has at most one active private room
    - Runs in the worker project (Requirement 23.3), because the Registry needs the Workers runtime
    - **Validates: Requirements 4.5, 5.3, 5.6, 6.1, 6.3, 7.2, 23.3, 23.6**

- [x] 3. Private rooms in the Dashboard
  - [x] 3.1 Add private room methods to `src/client/dashboard/dashboard-model.ts`
    - `createPrivateRoom(form)` and `allowUsername(roomId, username)` call the new routes and keep the refusal `field` and `message` in the snapshot
    - On success, announce once through the StatusAnnouncer and speak through `say()`: "Private room <name> created. You are in the room."
    - Room cards include full and invite-only private views from `roomsOverview`
    - _Requirements: 4.2, 4.4, 4.8, 4.9, 5.2, 5.4_
  - [x] 3.2 Build `src/client/dashboard/RadiusMap.tsx` and its dark map tokens
    - SVG `viewBox="0 0 240 240"`, pin at the center, circle of radius 100 for 10 km, N, S, E and W markers from `destinationPoint` with a local equirectangular projection, scale bar labeled 0, 5 and 10 km
    - `role="img"`, `<title>` "Map of the area around <code>" and a `<desc>` naming the code, the province or state and the 10 km circle
    - Declare `--map-bg`, `--map-line` and `--map-pin` in `styles/tokens.css` for the dark theme with `contrast:` comments marked `ui` (light pairs come in task 5.2)
    - _Requirements: 8.1, 8.2, 8.3, 8.7_
  - [x] 3.3 Add the create form and private cards to `src/client/routes/dashboard.tsx`
    - Order: fixed cards, private cards, then a "Create a private room" button that opens an in-place form with "Room name", "Postal or ZIP code", "Usernames to invite" and "Create"
    - On a refusal keep the typed values and focus the field named in `field`; when the form closes, focus the button that opened it, never the page body
    - Full private card: name, area label, RadiusMap, clock, seats, Enter, Move or Leave; the creator also gets an "Add a username" field
    - Invite-only card: "Invite only, created by <creator>", no button
    - With more than 4 cards, the room list scrolls and is a focusable labeled region
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.9, 5.2, 5.4, 5.8, 8.1, 22.4_
  - [x] 3.4 Add the data credits to the Dashboard footer
    - One line crediting Statistics Canada (FSA boundary file), the US Census Bureau (ZCTA Gazetteer) and Health Canada (Canadian Nutrient File), with the licence name "Open Government Licence - Canada" as a link
    - Declare its dark Color_Pair in `tokens.css` (the light pair comes in task 5.2)
    - _Requirements: 3.1, 3.2_
  - [x]* 3.5 Write unit tests for the dashboard model refusal handling
    - Each refusal keeps the form values and names the right field; success produces one announcement
    - _Requirements: 4.4, 4.8_

- [x] 4. Checkpoint: private rooms live
  - [x] 4.1 Write `scripts/e2e/private-room.mjs`
    - Uses test usernames that hold no checked-out place; writes all output to `.spike-out/`
    - Covers: create a room, an invitee enters, a non-invitee is refused, move between rooms, and the one-room-at-a-time rule
    - _Requirements: 24.2, 24.3, 24.4_
  - [x] 4.2 Verify and deploy
    - Run `pnpm run verify` until it passes
    - Run the cost-auditor pre-deploy and fix every blocker
    - Ask the user, then deploy; D1 stays untouched (no remote migration in this deploy)
    - Run `scripts/check-live.mjs` to confirm the live bundle
    - _Requirements: 21.4, 21.6, 22.1, 24.1_
  - [x] 4.3 Run the online private room test and the post-deploy cost check
    - Run `scripts/e2e/private-room.mjs` against the Live_Site
    - Run the cost-auditor post-deploy for Durable Object duration and RealtimeKit minutes in the test window
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 21.5, 24.2_

- [x] 5. Light and dark mode on every page
  - [x] 5.1 Implement the theme store in `src/client/theme.ts`
    - `getTheme`, `setTheme` and `subscribe` over localStorage `vm_theme`, default `"dark"`, read in `main.tsx` before the first render
    - Set `data-theme="dark" | "light"` on the `<html>` element so the Login, Setup, Dashboard and Store routes all follow the remembered choice
    - _Requirements: 10.2, 10.6_
  - [x] 5.2 Add both theme remaps to `src/client/styles/tokens.css`
    - Dashboard and Store: new `--l-*` tokens from the design's starting palette and one `html[data-theme="light"] .stage-frame` block that remaps every `--d-*` token
    - Login and Setup: keep the `:root` base tokens as the light values and add one `html[data-theme="dark"]` block that remaps every base token (`--text`, `--text-muted`, `--surface`, `--surface-alt`, `--focus`, `--border`, `--accent`, `--on-accent`, `--problem`) to new dark `--bd-*` values
    - Component CSS does not change
    - Declare every pair of both themes on every page with a `contrast:` comment, marking body text pairs `body` and border, focus and icon pairs `ui`; include the map tokens and the footer credit pair
    - Adjust colors until the script measures AA for all pairs and 7:1 for `body` pairs; keep every state shown by text or shape as well as color
    - _Requirements: 3.2, 8.7, 10.7, 10.8, 10.9, 10.10_
  - [x] 5.3 Add the body-pair warning to the vm-voice-a11y power
    - In `.kiro/powers/vm-voice-a11y/skills/voice-a11y-review/scripts/check.mjs`, list each `body` pair below 7:1 as a warning; keep failing any pair below AA and any `ui` pair below 3:1
    - Update `SKILL.md` in the same change so the skill and the script agree
    - _Requirements: 10.7, 10.8, 10.9, 22.1_
  - [x] 5.4 Implement `themeTalk(text)` in `src/shared/conversation.ts`
    - Returns `"light"`, `"dark"` or `null` for "switch to light mode", "switch to dark mode" and the accepted variants, with no model call
    - _Requirements: 10.4_
  - [x] 5.5 Write property test P5 in `src/shared/conversation.test.ts` (unit project)
    - **Property 5: Theme phrases**
    - Any accepted phrase with arbitrary filler words and punctuation maps to the matching theme; any generated shopping request returns `null`
    - **Validates: Requirements 10.4, 23.5, 23.6**
  - [x] 5.6 Wire voice theme commands through the protocol and ShopperAgent
    - `src/shared/protocol.ts`: server message `{ type: "vm_theme", theme }`; `ptt_mode` carries the current theme
    - `src/server/shopper-agent.ts`: answer `themeTalk` in code before any model call; reply "Light mode is already on" or "Dark mode is already on" when nothing changes
    - _Requirements: 10.4, 10.5_
  - [x] 5.7 Build the shared Theme_Toggle and add it to the store and dashboard
    - `src/client/ThemeToggle.tsx`: a button whose text names the mode it switches to ("Light mode" while dark is on, "Dark mode" while light is on), with `aria-pressed` true while light is on; switches at once without reload
    - Place it in the store top bar (also shown on the Checkout_Screen) and the dashboard top bar
    - On change, announce once through the StatusAnnouncer and speak once through `speech.ts`: "Light mode on" or "Dark mode on"
    - `store-session.ts` applies `vm_theme` messages through `setTheme` and sends the current theme in `ptt_mode`
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 22.5_
  - [x]* 5.8 Write a worker test for the voice theme turn
    - "switch to light mode" sends `vm_theme` with no model call; asking for the theme already on changes nothing
    - _Requirements: 10.4, 10.5_
  - [x] 5.9 Add the Theme_Toggle to the Login_Page and Setup_Page headers
    - Place `ThemeToggle` in the header of `src/client/routes/login.tsx` and `src/client/routes/setup.tsx`
    - Announce and speak the change as in 5.7; if a page has no StatusAnnouncer yet, mount the existing `StatusAnnouncer.tsx` there and add no other live region
    - The toggle takes no focus on page load, so the Setup h1 focus (Requirement 20.1, task 9.3) is unchanged; the online scan in 10.1 checks both themes on both pages
    - _Requirements: 10.1, 10.2, 10.3, 10.6, 22.5_

- [x] 6. Catalog growth
  - [x] 6.1 Choose the 20 new products and add their CNF mappings to `scripts/cnf/build-nutrition-sql.py`
    - Cover all 9 Catalog_Categories (Produce; Dairy; Dairy and eggs; Bakery; Pantry; Dairy alternatives; Meat and fish; Frozen; Snacks) and add fish (canned salmon), crustaceans and molluscs (frozen shrimp), sesame (tahini), mustard (Dijon mustard) and sulfites (dried apricots), so all 12 Priority_Allergens appear
    - Pick a real CNF 2015 FoodID for each from `.spike-out/cnf/FOOD NAME.csv` and generate nutrition per 100 g from the CNF data
    - Use the existing fictional house brands plus at most two new fictional names, each checked by web search for real brands
    - _Requirements: 11.2, 11.3, 11.4, 11.5, 11.6_
  - [x] 6.2 Write `migrations/0005_catalog_expand.sql`
    - Inserts for the 20 products (with nutrition, allergens and hand-written keywords checked against the migration 0003 ambiguity rules) and 6 coupons on new products expiring between 2027-02-01 and 2027-03-31
    - Inserts only: no UPDATE or DELETE; the existing 10 products (including 2% Milk and Old Cheddar Cheese in "Dairy") and 6 coupons stay unchanged
    - Comments note each product's recipe and the allergen source (recipe and Health Canada list)
    - _Requirements: 11.1, 11.2, 11.5, 11.7, 11.8_
  - [x] 6.3 Write worker tests for the catalog in `test/worker/catalog-expand.test.ts`
    - 30 products, 12 coupons, every product has CNF nutrition data, all 12 Priority_Allergens appear, all 9 categories appear, allergen names come only from `ALLERGENS`
    - The 10 existing products and 6 coupons are unchanged
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.7, 11.8_
  - [x] 6.4 Generate the 20 pictures (superseded as built: FLUX.1 schnell via `scripts/art/gen-products.mjs` and `migrations/0006_product_images.sql`, instead of a code-drawn `draw-products.mjs`; Addendum A item A9)
    - Plain Node, no new dependency: build each SVG from simple shapes on the existing dark-slate background, then save a 512 x 512 JPEG through the installed Chrome with the existing playwright-core screenshot
    - No text, letters, numbers, logos, AI image model or 3D; the 10 existing FLUX files stay untouched
    - Add one entry per picture to `public/products/manifest.json` with the script name, the date and the licence "own work, repository licence"
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6_
  - [x] 6.5 Back up the live D1 database and apply migration 0005 remotely
    - Export the live D1 database to `.spike-out/backups/d1-before-0005-<date>.sql` and confirm the file is not empty
    - Ask the user, then apply the migration to the live database and confirm 30 products and 12 coupons with a read-only query
    - Record the catalog and the new brands in PRD01
    - _Requirements: 11.8, 11.9, 25.1_

- [x] 7. Small store features
  - [x] 7.1 Add the Block party link (F4)
    - In RoomTalk in `src/client/store/components.tsx`, while the shopper is in no room, render the large link "Go to dashboard to select or create a room" (class `.go-dash-btn`, arrow `aria-hidden`) as the first item after the tab heading; do not render it while in a room
    - If the link had focus when it disappears, move focus to the next sensible control
    - The link opens `/dashboard?focus=rooms`; `src/client/routes/dashboard.tsx` then focuses the rooms heading
    - _Requirements: 13.1, 13.2, 13.3, 22.4_
  - [x] 7.2 Add the live level meter (F10)
    - The store snapshot carries `level` from 0 to 1 while recording
    - In `src/client/store/components.tsx`, while `stage === "recording"`, show `<meter id="mic-level" min="0" max="100">` with the plain text "Microphone level: good" (above 0.15), "low" (above 0.03) or "silent"; not a live region
    - The meter stops with recording and when the tab is hidden; no new timer
    - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.5_
  - [x] 7.3 Implement `isBareYes` and the bare "yes" branch (F9)
    - `isBareYes(text)` and a pure follow-up function (recent products in, reply kind and pending change out) in `src/shared/conversation.ts`
    - In `#decide` in `src/server/shopper-agent.ts`, after the pending branch and before the model turn: 0 recent products keeps the existing question; 1 makes a pending add of quantity 1 with "Add 1 <product>, <price>? Say yes or no."; 2 or more make a pending choice of the first 3 with prices
    - Replies come from `questionFor`, pass through the Speech_Rewriter, and the model column is "none (code)"; the cart changes only through the existing pending path
    - _Requirements: 17.1, 17.2, 17.3, 17.4, 17.5_
  - [x] 7.4 Write property test P4 in `src/shared/conversation.test.ts` (unit project)
    - **Property 4: Bare "yes"**
    - For arbitrary recent product lists and arbitrary bare "yes" spellings with nothing pending: the cart is unchanged, and the reply kind depends only on the count (0 no change, 1 pending add of quantity 1, 2 or more a pending choice of the first 3)
    - **Validates: Requirements 17.1, 17.2, 17.3, 17.4, 23.4, 23.6**
  - [x] 7.5 Implement `#withInterim` in `src/server/shopper-agent.ts` (F8)
    - Wrap `classifyAnswer` and `classifyAllergyChange` in `#decide`; `this.#timers.once("interim:<connection id>", INTERIM_MS, ...)` with `INTERIM_MS = 3000` only sets a flag; yield "One moment. " once if the flag is set and nothing was spoken yet this turn
    - Add `// cost-cap: INTERIM_MS (3 s), one-shot; cleared in finally, onCallEnd and onClose`; clear the timer in `finally`, `onCallEnd` and `onClose`
    - If the generator logic cannot run outside the Workers runtime, move it into a pure helper that takes the TimerRegistry and keep `#withInterim` as a thin wrapper
    - _Requirements: 16.1, 16.2, 16.3, 16.4, 16.5, 21.1, 21.2, 21.3_
  - [x] 7.6 Write a unit test for the interim line with fake timers
    - With Vitest fake timers: a slow classification yields "One moment." once after 3 s; a fast one yields nothing; a turn never yields it twice; the timer is cleared after success, error, abort, call end and socket close
    - _Requirements: 16.1, 16.2, 16.4, 16.5, 21.2_

- [x] 8. Microphone selector and permission listener
  - [x] 8.1 Implement `src/client/audio/mic-device.ts` (F5)
    - `listMics()` from `enumerateDevices`, `chosenMic()` and `chooseMic(id)` over sessionStorage `vm_mic`, `onMicsChanged(fn)` with a `devicechange` listener and a remover
    - _Requirements: 14.1, 14.3, 14.5_
  - [x] 8.2 Pass the chosen device to `requestMic` and `PushToTalkInput`
    - `requestMic(deviceId?)` in `src/client/setup/mic-check.ts` and `PushToTalkInput.start()` in `push-to-talk-input.ts` pass `{ deviceId: { exact: id } }`
    - On `OverconstrainedError` or `NotFoundError`, retry once with the default microphone, clear the choice and say "Your chosen microphone is not connected. Using the default microphone."
    - _Requirements: 14.2, 14.4_
  - [x] 8.3 Use the chosen microphone for J in `src/client/room/room-controller.ts`
    - First check the RealtimeKit SDK types for a microphone device setter
    - If it exists, switch to the chosen device before enabling audio
    - If it does not, J uses the default microphone (confirmed by the user on 2026-11-19); expose `canChooseMic: false` so the Talk panel shows "The Block party uses your default microphone" next to the Mic_Selector (task 8.4)
    - Record which path was taken, and the SDK type that decided it, in PRD01
    - _Requirements: 14.2, 14.7_
  - [x] 8.4 Add the Mic_Selector to the Setup page and the Talk panel
    - `<label for="mic-select">Microphone</label>` and `<select id="mic-select">` in `src/client/routes/setup.tsx` and under the microphone buttons in `src/client/store/components.tsx`, with a "Default microphone" option
    - While an F hold, a J hold or a press-to-talk button is on, disable the select and show "Stop talking to change the microphone."
    - The list updates on `devicechange`; the listener is removed when the page closes
    - In the Talk panel, when `canChooseMic` is false, show the plain text "The Block party uses your default microphone" next to the select
    - _Requirements: 14.1, 14.5, 14.6, 14.7, 22.4, 22.5_
  - [x] 8.5 Implement `watchMicPermission` and use it on setup and store (F6)
    - `watchMicPermission(fn)` in `mic-check.ts` queries the PermissionStatus once, adds a `change` listener and returns a remover
    - `setup-flow.ts` runs `checkMic()` on each change; `store-session.ts`, when the state leaves `granted`, ends the call, leaves the voice chat and calls `onMicLost()` to open the Setup page with the reason
    - Both remove the listener on dispose
    - _Requirements: 15.1, 15.2, 15.3, 21.2_
  - [x]* 8.6 Write unit tests for `mic-device.ts` and `watchMicPermission`
    - Stubbed `navigator.mediaDevices` and `navigator.permissions`: the stored choice survives a list change, the remover detaches each listener
    - _Requirements: 14.3, 14.5, 15.3_

- [x] 9. Setup page
  - [x] 9.1 Draw the six Failure_Drawings in `public/setup/`
    - `os-privacy-microphone.svg`, `browser-permission-prompt.svg`, `connect-microphone.svg`, `close-other-apps.svg`, `check-mute-and-input.svg`, `reload-browser.svg`
    - Generic window shapes and plain words, no OS or browser logos, only declared colors
    - _Requirements: 19.1, 19.2, 19.3_
  - [x] 9.2 Extend `fixFor` and add Technical details
    - `fixFor(problem, platform, detail)` in `mic-check.ts` returns `{ title, steps, drawing, detail }` for all six causes; the alt text stays the joined steps
    - In `src/client/routes/setup.tsx`, on failure show `<details className="tech-details"><summary>Technical details</summary><code>{name}: {message}</code></details>`, closed by default
    - _Requirements: 19.1, 19.3, 19.4, 19.5_
  - [x] 9.3 Focus the Setup h1 on open
    - `usePageHeading("Microphone check - Virtual Mart")` focuses the h1 at first mount; the primary-button focus effect runs only after the first step change, guarded by a `useRef` flag
    - _Requirements: 20.1, 20.2_
  - [x] 9.4 Add the `vm_signed_in` cookie and skip the signed-out session call
    - `src/server/session.ts`: `startSession` sets `vm_signed_in=1` (not HttpOnly, SameSite=Lax, same lifetime as `vm_session`, no secret); `endSession` clears it
    - `src/client/api.ts`: `api.session()` returns `{ ok: false }` at once when the cookie is missing, so the Login_Page logs no console error
    - _Requirements: 20.3, 20.4_
  - [x] 9.5 Extend `test/worker/auth.test.ts`
    - `/api/session` still answers 401 without a session; sign-in sets `vm_signed_in` with SameSite=Lax and no HttpOnly; sign-out clears it
    - _Requirements: 20.3, 20.4_

- [x] 10. Final checkpoint
  - [x] 10.1 Extend the online test scripts
    - `scripts/e2e/store-ui.mjs`: the Theme_Toggle (text "Light mode" in dark, "Dark mode" in light, `aria-pressed` true in light), 30 products and the Block party link
    - `scripts/e2e/a11y-scan.mjs`: scan each of the Login_Page, Setup_Page, Dashboard with and without a Private_Room, Store_Page and Checkout_Screen once in Dark_Theme and once in Light_Theme; the toggle is present on each page and the remembered Theme carries from Login to Store; Setup h1 focus; zero console errors on the Login_Page before sign-in
    - All output to `.spike-out/`
    - _Requirements: 20.1, 20.3, 22.2, 24.2, 24.3_
  - [x] 10.2 Verify and run the mutation check
    - Run `pnpm run verify` until it passes
    - Run each property (P1 to P6) once against a deliberately broken version of its code, confirm it fails, then restore the code and confirm `pnpm run verify` passes again; report each result to the user
    - _Requirements: 21.6, 22.1, 23.1, 23.2, 23.3, 23.4, 23.5_
  - [x] 10.3 Pre-deploy cost check, deploy and confirm the live bundle
    - Run the cost-auditor pre-deploy and fix every blocker
    - Ask the user, then deploy; run `scripts/check-live.mjs`
    - _Requirements: 21.4, 24.1_
  - [x] 10.4 Run the online tests on the Live_Site
    - `store-ui.mjs`, `a11y-scan.mjs` (both themes, 0 violations), `private-room.mjs` and `eval.mjs`, with test usernames that hold no checked-out place
    - _Requirements: 22.2, 24.2, 24.3, 24.4_
  - [x] 10.5 Run the a11y-reviewer live walk and fix the findings
    - Keyboard walk of the login, setup, dashboard, store and checkout pages in both themes on the Live_Site
    - Fix every finding; after fixes, repeat `pnpm run verify`, the cost-auditor pre-deploy, deploy and `check-live.mjs`
    - _Requirements: 22.3, 22.4_
  - [x] 10.6 Post-deploy cost check and hand-off for screen reader tests
    - Run the cost-auditor post-deploy for Durable Object duration and RealtimeKit minutes in the test window
    - Tell the user to turn the Chrome DevTools MCP off before VoiceOver tests (PRD01 D68)
    - _Requirements: 21.5_
  - [x] 10.7 Write `.kiro/specs/phase3-addons/e2e-checklist.md`
    - A user checklist section for this spec in the style of the phase 2 checklist: private rooms on two laptops, light and dark mode on every page with VoiceOver and NVDA, and the mic selector with a headset
    - _Requirements: 24.2_
  - [x] 10.8 Final docs sync
    - PRD01: geocoding scope (Ontario and California, in code), AI Search dropped, private rooms, light and dark mode on every page, the 30-product catalog, each data licence, checklist status
    - ADR001: tech stack rows for the area table and its sources, per-creator meetings, the interim timer in the cost rules
    - Confirm with `git status` that nothing under `.kiro/evidence/` changed
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 25.1, 25.2, 25.3_

- [x] 11. Addendum A refinements (as built, see requirements.md Addendum A)
  - [x] 11.1 Public rooms by city and curated area: Step 1 Toronto / San Francisco switcher, Step 2 area select (CURATED_AREAS, 11 areas), Step 3 Public / Private select; `public_rooms`, `POST /api/rooms/public`, `canCreatePublicRoom` with the 10 km overlap guard
    - _Requirements: 4.1, 4.2, 8.6_
  - [x] 11.2 Reusable public-area meetings (`area_meetings`, at most 11)
    - _Requirements: 9.3_
  - [x] 11.3 Option 2B: leave RealtimeKit 2 s after J release (`ROOM_AFTER_RELEASE_MS`) plus server kick on `/api/room/leave` and idle socket close; unit test in `room-controller.test.ts`
    - _Requirements: 9.5, 21.1_
  - [x] 11.4 Option 1B: permission-driven setup, returning shoppers skip Setup, "Test microphone" link
    - _Requirements: 15.1, 15.2_
  - [x] 11.5 Dashboard silent for screen readers (`ThemeToggle speak={false}`, StatusAnnouncer only)
    - _Requirements: 4.8, 10.3_
  - [x] 11.6 Store details: chat persists until an order is placed, "Tax (13%)", ET and PT room times, "Show all" button, always-visible scrollbars
    - _Requirements: 22.1_
  - [x] 11.7 Live address https://virtual-mart.phenomleads.com (custom domain)
    - _Requirements: 24.1_

## Notes

- Tasks marked with `*` are optional extra example tests. Every property test (P1 to P5) and every test the plan names (worker tests in 2.7, 6.3 and 9.5, the fake-timer test in 7.6) is required. P6 is checked by the a11y script in `pnpm run verify` (task 5.3).
- `lookupArea` lives in `src/shared/area-lookup.ts` so the client never imports the 70 kB table; the design names the function but not its file.
- P3 runs in the worker project (Requirement 23.3); P1, P2, P4 and P5 run in the unit project.
- Tasks 4.2, 6.5, 10.3 and 10.5 deploy or change the live database; each asks the user first.
- The user confirmed on 2026-11-19: at most 4 invitees at creation, J falls back to the default microphone when the SDK cannot select a device (task 8.3 implements either path), no allowlist removal, 9 categories with no change to existing products, and light and dark mode on every page with dark as the default.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["0.1"] },
    { "id": 1, "tasks": ["0.2", "1.1", "1.7", "2.1"] },
    { "id": 2, "tasks": ["1.2", "1.3", "1.8", "2.4"] },
    { "id": 3, "tasks": ["1.4", "2.2", "2.5"] },
    { "id": 4, "tasks": ["1.5", "1.9", "2.3"] },
    { "id": 5, "tasks": ["1.6", "2.6"] },
    { "id": 6, "tasks": ["2.7", "2.8", "3.1", "3.2"] },
    { "id": 7, "tasks": ["3.3", "3.5"] },
    { "id": 8, "tasks": ["3.4", "4.1"] },
    { "id": 9, "tasks": ["4.2"] },
    { "id": 10, "tasks": ["4.3"] },
    { "id": 11, "tasks": ["5.1", "5.3", "5.4"] },
    { "id": 12, "tasks": ["5.2", "5.5", "5.6"] },
    { "id": 13, "tasks": ["5.7", "5.8"] },
    { "id": 14, "tasks": ["5.9", "6.1", "6.4", "7.5"] },
    { "id": 15, "tasks": ["6.2", "7.1", "7.6"] },
    { "id": 16, "tasks": ["6.3", "7.2"] },
    { "id": 17, "tasks": ["6.5", "7.3", "8.1"] },
    { "id": 18, "tasks": ["7.4", "8.2", "8.3"] },
    { "id": 19, "tasks": ["8.4", "8.5", "9.1", "9.4"] },
    { "id": 20, "tasks": ["8.6", "9.2", "9.5"] },
    { "id": 21, "tasks": ["9.3"] },
    { "id": 22, "tasks": ["10.1"] },
    { "id": 23, "tasks": ["10.2"] },
    { "id": 24, "tasks": ["10.3"] },
    { "id": 25, "tasks": ["10.4"] },
    { "id": 26, "tasks": ["10.5"] },
    { "id": 27, "tasks": ["10.6", "10.7"] },
    { "id": 28, "tasks": ["10.8"] }
  ]
}
```
