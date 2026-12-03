# Design: Phase 3 add-ons

Requirements: `requirements.md` in this folder (Requirements 1-25). No 3D. Feature 7 (AI Search) is dropped.

## Overview

All features build on the phase 2 store and the neighborhood rooms (phase 2 Addendum A). The stack does not change: Workers with Hono, the ShopperAgent and Registry Durable Objects, the D1 catalog, React 19 with TanStack Router, and RealtimeKit for the Block party. No new npm dependencies are added.

| Feature | Main files | Requirements |
|---|---|---|
| Area codes and lookup | `src/shared/area-code.ts` (new), `src/shared/area-table.ts` (new, generated), `scripts/geo/build-area-table.py` (new) | 1, 2, 3 |
| F1 Private rooms | `src/shared/rooms.ts`, `src/shared/geo.ts` (new), `src/server/registry.ts`, `realtime.ts`, `shopper-agent.ts`, `index.ts`, `routes/dashboard.tsx`, `dashboard-model.ts`, `dashboard/RadiusMap.tsx` (new) | 4-9 |
| F2 Light and dark mode | `src/client/theme.ts` (new), `ThemeToggle.tsx` (new), `styles/tokens.css`, `routes/login.tsx`, `routes/setup.tsx`, `shared/conversation.ts`, `shared/protocol.ts`, vm-voice-a11y script | 10 |
| F3 Catalog | `migrations/0005_catalog_expand.sql` (new), `migrations/0006_product_images.sql` (new), `scripts/cnf/build-nutrition-sql.py`, `scripts/art/gen-products.mjs` (new), `public/products/` | 11, 12 |
| F4 Block party link | `store/components.tsx` | 13 |
| F5 Mic selector | `audio/mic-device.ts` (new), `push-to-talk-input.ts`, `setup-flow.ts`, `store-session.ts`, `room-controller.ts` | 14 |
| F6 Permission listener | `setup/mic-check.ts`, `setup-flow.ts`, `store-session.ts` | 15 |
| F8 "One moment." | `server/shopper-agent.ts` | 16 |
| F9 Bare yes | `shared/conversation.ts`, `server/shopper-agent.ts` | 17 |
| F10 Level meter | `store/components.tsx` | 18 |
| F11 Setup drawings | `public/setup/*.svg` (6 new), `mic-check.ts`, `routes/setup.tsx` | 19 |
| F12 Focus and clean login | `routes/setup.tsx`, `server/session.ts`, `client/api.ts` | 20 |

## Architecture

```mermaid
flowchart LR
  Browser[React app: dashboard, store, setup] -->|/api/rooms/*, /api/room/token| Worker[Hono Worker]
  Browser -->|WebSocket, F hold| Agent[ShopperAgent DO]
  Worker --> Registry[Registry DO: rooms, hours, allowlists, meetings]
  Worker --> Area[area-code.ts + area-table.ts]
  Worker --> RTK[RealtimeKit REST: create meeting, token]
  Agent --> Registry
  Agent --> D1[(D1 catalog)]
  Browser -->|J hold| RTKClient[RealtimeKit SDK]
```

The Worker validates input and looks up areas. The Registry owns every room rule. The ShopperAgent owns the store assistant turn, the interim line and the bare "yes" rule. The browser owns the theme, the microphone choice, the permission listener and the level meter.

## Components and Interfaces

Each feature section below lists its components and interfaces. The main ones are:

| Component | Interface | Section |
|---|---|---|
| Code normalizer | `normalizeAreaCode(text)` | Area codes |
| Area lookup | `lookupArea(code)` | Area codes |
| Geo helpers | `distanceKm(a, b)`, `destinationPoint(a, bearingDeg, km)` | F1 |
| Registry | `createPrivateRoom`, `allowInPrivateRoom`, `enterRoom`, `roomsOverview`, `meetingFor`, `saveMeeting` | F1 |
| Meetings | `createMeeting(cfg, title)`, `roomConfig(env, key, meetingId?)`, `joinRoom(key, endsAt, meetingId?)` | F1 |
| Worker routes | `POST /api/rooms/private`, `POST /api/rooms/private/allow`, `POST /api/rooms/enter`, `POST /api/room/token` | F1 |
| Theme store | `getTheme`, `setTheme`, `subscribe`, `themeTalk(text)` | F2 |
| Mic devices | `listMics`, `chosenMic`, `chooseMic`, `onMicsChanged`, `requestMic(deviceId?)` | F5 |
| Permission watcher | `watchMicPermission(fn)` | F6 |
| Interim line | `#withInterim(connection, work)` | F8 |
| Bare yes | `isBareYes(text)` | F9 |
| Setup fixes | `fixFor(problem, platform, detail)` | F11 |

## Data Models

- Room types in `src/shared/rooms.ts`: `PrivateRoomId`, `AnyRoomId`, `PrivateRoomInfo`, and `RoomView` and `MyRoom` with `privateRoom`. See "Room ids and types".
- Registry tables `private_rooms`, `private_room_allowed` and `user_meetings`, plus private rows in the existing `room_hours`. See "Registry tables".
- Area table `AREAS: Record<string, [lat, lng, label]>`. See "Area table".
- Catalog: migration `0005_catalog_expand.sql` that only inserts 20 products and 6 coupons. See F3.
- Browser storage: localStorage `vm_theme`, sessionStorage `vm_mic`, cookie `vm_signed_in`.
- Protocol: server message `{ type: "vm_theme", theme }`; `ptt_mode` carries the current theme.

## Area codes (Requirements 1-3)

### Normalizer (`src/shared/area-code.ts`, pure)

`normalizeAreaCode(text)` returns `{ country: "CA", code, fsa }`, `{ country: "US", code, zip }` or `null`.

- Canada: trim, upper case, remove one space or dash between the halves, then match six characters in the order letter-digit-letter-digit-letter-digit. The result is written "A1A 1A1". `fsa` is the first 3 characters.
- US: 5 digits, or 5 digits, a dash and 4 digits. The result is the first 5 digits.
- Anything else returns `null`. The caller then shows and speaks the line of Requirement 1.4.
- The function is idempotent by construction: each output is itself an accepted input form (Requirement 1.5).

### Area table (`src/shared/area-table.ts`, generated, never edited by hand)

- A header comment names the script, the date, the source files and their licences (Requirement 2.8).
- `AREAS: Record<string, [lat, lng, label]>` is keyed by Ontario FSA (first letter K, L, M, N or P; about 520 entries) or California ZCTA (about 1,760 entries). Coordinates have 4 decimals. The file is about 70 kB and only the Worker imports it.
- `lookupArea(code)` returns `{ lat, lng, label, country }` or `null`. On `null` the caller shows and speaks the line of Requirement 2.6.
- The write guard hook blocks hand edits to this file, as it does for the other generated files.

### Build script (`scripts/geo/build-area-table.py`, run once by hand)

- Inputs sit in `.spike-out/geo/`, which is gitignored: the Statistics Canada 2021 Census FSA boundary file and the US Census Bureau ZCTA Gazetteer file.
- Canada: the boundary file has polygons only. The script takes the area centroid of the largest ring of each FSA (shoelace formula) and converts it to latitude and longitude. If reading the shapefile in plain Python is impractical, the file is converted once to GeoJSON with a tool on the Mac.
- US: the script reads `INTPTLAT` and `INTPTLONG` from the Gazetteer and keeps California only (ZIP prefixes 900 to 961).
- Both licences are checked on their official pages before use and recorded in PRD01 (Requirement 2.9).

### Credits (Requirement 3)

The dashboard footer shows one line: "Areas: Statistics Canada FSA boundary file and US Census Bureau ZCTA Gazetteer. Nutrition: Health Canada Canadian Nutrient File. Open Government Licence - Canada". The licence name is a link. Its color pair is declared in both themes (Requirements 3.1, 3.2).

## F1 Private rooms (Requirements 4-9)

### Room ids and types (`src/shared/rooms.ts`)

- As built (Addendum A item A1), the 4 fixed rooms (`RoomKey`, `RTK_ROOM_MEETINGS`) are replaced by public rooms created on demand: `PublicRoomId` (`pub_<area>_<startedAt>`), `AnyRoomId = PublicRoomId | PrivateRoomId`, `isPublicRoomId`, and `CURATED_AREAS` (6 Toronto FSAs, 5 San Francisco ZIPs) with `areasForCity` and `curatedArea`. See "Public rooms (as built)" below.
- A private room id is `p_<creator>_<startedAt>`.
- New types and helpers:
  - `PrivateRoomId`, the template literal type `` `p_${string}` ``.
  - `AnyRoomId = RoomKey | PrivateRoomId`.
  - `isPrivateRoomId(id)`.
  - `PrivateRoomInfo { id, name, creator, area: { code, label, lat, lng } }`.
- `RoomView` and `MyRoom` use `key: AnyRoomId` and add `privateRoom: PrivateRoomInfo | null`.
- A Non_Invitee receives only `{ key, invitedOnly: true, creator }` (Requirement 5.8).
- `roomStatus` and `roomEndsAt` are reused as they are.

### Registry tables

```sql
CREATE TABLE IF NOT EXISTS private_rooms (
  id TEXT PRIMARY KEY,
  creator TEXT NOT NULL,
  name TEXT NOT NULL,
  area_code TEXT NOT NULL,
  area_label TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  started_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS private_room_allowed (
  room_id TEXT NOT NULL,
  username TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (room_id, username)
);
CREATE TABLE IF NOT EXISTS user_meetings (
  username TEXT PRIMARY KEY,
  meeting_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
```

- A private room's hour is one row in the existing `room_hours` table with `id = room = <private id>`. Each private room has exactly one hour (Requirement 4.7).
- Members, checkouts, shares and the room log reuse `room_members`, `room_log`, `checkoutInRoom`, `hourShares` and `appendRoomLine` unchanged. Requirement 7 therefore needs no new rule code.
- An active private room is a `private_rooms` row with `ends_at > now`.
- `#forgetOldRooms` also deletes `private_rooms` and `private_room_allowed` rows older than 30 days. `user_meetings` rows are never deleted (Requirement 9.3).

### Registry methods

The Registry handles one call at a time, so these methods cannot race (Requirement 6.1).

| Method | Behavior | Requirements |
|---|---|---|
| `createPrivateRoom(username, name, area, invitees, meetingId, now)` | Refuses if the creator has an active private room (4.5) or a checked-out place in another room (6.3). Leaves the current room (6.2). Inserts the `private_rooms` row and a `room_hours` row ending at `roomEndsAt(now)`. Puts the creator and the invitees on the allowlist and the creator in `room_members`. Returns `MyRoom`. | 4.5, 4.7, 6.2, 6.3 |
| `allowInPrivateRoom(creator, roomId, username, now)` | Creator only, open rooms only, valid usernames only (5.1). Inserts into the allowlist only; never changes `room_members` (5.3). | 5.1, 5.3 |
| `enterRoom` (extended) | Refuses a private id unless the caller is on its allowlist (5.6, 5.7). Then applies the same full, last call and checked-out rules as fixed rooms. | 5.6, 5.7, 7 |
| `roomsOverview` | Returns the 4 fixed rooms, the open private rooms the caller is allowed in (full view), and other open private rooms as invite-only views. | 5.8 |
| `meetingFor(username)` / `saveMeeting(username, meetingId, now)` | Read and write `user_meetings`. | 9.3 |

### Meetings (`src/server/realtime.ts`)

- `createMeeting(cfg, title)` is the RealtimeKit create-meeting call already used in `scripts/realtime-setup.mjs`. The endpoint and body are checked in `ext-docs/` before coding.
- `roomConfig(env, key, meetingId?)` uses the given meeting id instead of the fixed map when one is passed.
- The create route calls `meetingFor(creator)`. If there is none, it calls `createMeeting` and then `saveMeeting`. If creation fails, no room is made (Requirement 9.4).
- There are at most 15 usernames, so there are at most 15 meetings (Requirement 9.3).
- `ShopperAgent.joinRoom(key, endsAt, meetingId?)` keeps one participant id per room id. The cap alarm at room end and `endRoomVisit` are unchanged (Requirement 9.5).

### Worker routes

All routes sit behind the session check and parse their bodies with zod.

| Route | Body | Answer |
|---|---|---|
| `POST /api/rooms/private` | `{ name, areaCode, invitees: string[] }`, at most 4 invitees (the room holds 5 with the creator) | `{ ok: true, room }` or `{ ok: false, field, message }`, with the exact lines of 1.4, 2.6, 4.3, 4.5, 4.9, 6.3 and 9.4 |
| `POST /api/rooms/private/allow` | `{ roomId, username }` | `{ ok: true }` or `{ ok: false, message }` |
| `POST /api/rooms/enter` | `{ room }`, fixed or private | Shape unchanged |
| `POST /api/room/token` | Unchanged | Uses the private meeting id for a private room |

### Dashboard UI

- Order: fixed room cards, then private room cards, then a "Create a private room" button.
- The button opens an in-place form with "Room name", "Postal or ZIP code", "Usernames to invite" (comma separated) and a "Create" button.
- On a refusal the form keeps the typed values and moves focus to the field named in `field` (Requirement 4.4).
- A full private card shows the name, the area label, a small RadiusMap, the clock, the seats and the Enter, Move or Leave button. The creator also gets an "Add a username" field.
- An invite-only card says "Invite only, created by <creator>" and has no button.
- When there are more than 4 cards, the room list scrolls and can take keyboard focus.
- The success line of Requirement 4.8 goes through the dashboard StatusAnnouncer only; the dashboard never uses `say()` (Addendum A item A8).
- As built (Addendum A item A1), the bullets above are replaced by the three-step create flow below.

### Public rooms (as built, Addendum A items A1-A3)

- Registry tables: `public_rooms` (id, creator, name, area_code, area_label, lat, lng, started_at, ends_at) and `area_meetings (area_code PRIMARY KEY, meeting_id, created_at)`; a public hour is one `room_hours` row with the public id, so members, checkout, fee shares and the room log reuse the existing code.
- `canCreatePublicRoom(username, area, now)` refuses a checked-out shopper and any new public room in the same area or within `PUBLIC_ROOM_OVERLAP_KM` (10 km, `distanceKm`) of an open one, naming that room; `createPublicRoom` then creates it, reusing or saving the area's meeting (at most 11).
- Route `POST /api/rooms/public` (`{ area, name }`, behind the session check, zod). Private rooms keep `POST /api/rooms/private` and `/allow`.
- Dashboard: inside `.rooms-scroll`, Step 1 Toronto / San Francisco switcher, Step 2 area `<select>` from `areasForCity`, Step 3 Public / Private `<select>`, then name (and invitees for private). Times show ET and PT.

### RadiusMap and `src/shared/geo.ts` (Requirement 8)

- `geo.ts` is pure. `distanceKm(a, b)` uses the Haversine formula with R = 6371 km. `destinationPoint(a, bearingDeg, km)` returns the point at that bearing and distance.
- The SVG has `viewBox="0 0 240 240"`. The pin sits at the center. A circle of radius 100 stands for 10 km.
- The N, S, E and W markers come from `destinationPoint(center, 0 | 180 | 90 | 270, 10)`, projected with a local equirectangular projection. They land on the circle within rounding.
- A scale bar shows 0, 5 and 10 km.
- The SVG has `role="img"`, a `<title>` such as "Map of the area around M5V" and a `<desc>` such as "Center of M5V, Toronto, Ontario, with a 10 kilometer circle." (Requirement 8.3).
- Colors come from the tokens `--map-bg`, `--map-line` and `--map-pin`, declared in both themes at 3:1 or more (Requirement 8.7).
- The server never uses distance (Requirement 8.6).

## F2 Light and dark mode (Requirement 10)

Both themes are available on every page: Login, Setup, Dashboard and Store (including Checkout). Dark is the default everywhere, and the remembered choice applies on all pages (decision of 2026-11-19).

- `src/client/theme.ts` is a small external store with `getTheme`, `setTheme` and `subscribe`. It uses the localStorage key `vm_theme`, defaults to `"dark"` and is read in `main.tsx` before the first render (Requirement 10.6).
- `data-theme="dark" | "light"` is set on the `<html>` element, so one attribute covers every route.
- Two token families exist today, and both get a remap in `styles/tokens.css`:
  - Login and Setup use the light-page base tokens from `:root` (`--text`, `--surface`, `--surface-alt`, `--focus`, `--border`, `--accent`, `--on-accent`, `--problem`), read by `base.css`. Those values become the Light_Theme. A new block, `html[data-theme="dark"]`, remaps every base token to a dark value (new `--bd-*` tokens taken from the existing `--d-*` palette where a match exists). So Login and Setup open dark by default, as the decision asks.
  - Dashboard and Store use the `--d-*` tokens inside `.stage-frame`. New `--l-*` tokens and one block, `html[data-theme="light"] .stage-frame`, remap every `--d-*` token.
- Component CSS does not change. Every pair of both themes on every page is declared with a `contrast:` comment, including the new dark pairs for Login and Setup; borders, focus rings and icons are marked `ui` (Requirement 10.7). The script measures each declared pair, so no pair is assumed.
- The a11y script already fails any pair below AA (Requirement 10.8). New: pairs marked `body` warn below 7:1 (Requirement 10.9). The skill and the script change together.
- Starting palette, to be measured by the script rather than assumed:

| Role | Color |
|---|---|
| Background | #F5F0E6 |
| Panel | #FAF7F0 |
| Card | #FFFFFF |
| Text | #12161F |
| Muted text | #3B4250 |
| Focus and links | #004299 |
| Warning | #7A3300 on #FDEBD5 |
| Coupon | #0B5A2E on #E3F4E8 |

- One shared `ThemeToggle.tsx` button sits in the header of every page: the Login page header, the Setup page header, the dashboard top bar and the store top bar (also visible on Checkout) (Requirement 10.1). Its text names the mode it switches to: "Light mode" while dark is on, "Dark mode" while light is on. `aria-pressed` is true while light is on. It switches at once without a reload (Requirement 10.2). It announces "Light mode on" or "Dark mode on" once through the page's StatusAnnouncer and, on every page except the dashboard, speaks it once through `speech.ts` (Requirement 10.3). The dashboard uses `<ThemeToggle speak={false} />`, so it never talks over VoiceOver or NVDA (Addendum A item A8). A page without a StatusAnnouncer today gets one; no other live region is added (rule VA-1).
- Voice: `themeTalk(text)` in `conversation.ts` returns `"light"`, `"dark"` or `null`. Code answers it with no model call (Requirements 10.4, 10.5). The server sends `{ type: "vm_theme", theme }`. The page reports the current theme in `ptt_mode`, so an "already on" reply is correct.
- Shapes and words show every state as in dark mode (Requirement 10.10).

## F3 Catalog (Requirements 11, 12)

- 9 categories: Produce; Dairy; Dairy and eggs; Bakery; Pantry; Dairy alternatives; Meat and fish; Frozen; Snacks. The 10 existing products already use the first 6 names. "Dairy" stays its own category: 2% Milk and Old Cheddar Cheese do not move, and no existing row is updated (Requirement 11.8). The new products fill Meat and fish, Frozen and Snacks and add to the others.
- 20 new products make all 12 Priority_Allergens appear (Requirement 11.3). The existing 10 products cover milk, eggs, soy, peanuts, tree nuts, wheat and gluten sources. The new ones must add fish (canned salmon), crustaceans and molluscs (frozen shrimp), sesame (tahini), mustard (Dijon mustard) and sulfites (dried apricots).
- Each new product uses a real CNF 2015 FoodID from `.spike-out/cnf/FOOD NAME.csv`. `build-nutrition-sql.py` gets the 20 mappings (Requirement 11.4).
- Allergen labels use only Priority_Allergen names. The recipe for each product is noted in migration comments (Requirement 11.5).
- Brands: the existing fictional house brands (Sunny Farm, Lakeview, Maple Ridge, Green Valley) plus at most two new fictional names, each checked by web search (Requirement 11.6).
- 6 coupons expire between 2027-02-01 and 2027-03-31 (Requirement 11.7).
- The migration has inserts only and no UPDATE or DELETE (Requirement 11.8). The live D1 database is exported to `.spike-out/backups/d1-before-0005-<date>.sql` first (Requirement 11.9).
- Keywords are written by hand and checked against the ambiguity rules, for example "milk" versus "rice milk" (migration 0003).

### Pictures (`scripts/art/gen-products.mjs`, Requirement 12)

- The script generates each picture with FLUX.1 schnell on Workers AI, with the same studio prompt style and dark-slate background as the first 10, saved as a 512x512 JPEG in `public/products/` (user decision; it replaced the planned code-drawn `draw-products.mjs`).
- `migrations/0006_product_images.sql` sets the image file for the 20 new products.
- No text, numbers or logos in the prompts or pictures (Requirement 12.3). No 3D (Requirement 12.4).
- `manifest.json` gets one entry per picture with the script, the model, the date and the licence (Requirement 12.6).
- The 10 existing FLUX files are not touched (Requirement 12.5).

## F4 Block party link (Requirement 13)

- In RoomTalk, when the shopper is in no room, the first element after the tab heading is a large link: "Go to dashboard to select or create a room". The arrow is `aria-hidden`. The class is `.go-dash-btn` (Requirement 13.1).
- The link opens `/dashboard?focus=rooms`, and the dashboard moves focus to the rooms heading (Requirement 13.2).
- The link is not rendered while the shopper is in a room (Requirement 13.3).

## F5 Microphone selector (Requirement 14)

- `audio/mic-device.ts`:
  - `listMics()` lists audio inputs from `enumerateDevices`.
  - `chosenMic()` and `chooseMic(id)` use the sessionStorage key `vm_mic` (Requirement 14.3).
  - `onMicsChanged(fn)` adds a `devicechange` listener and removes it on dispose (Requirement 14.5).
- `requestMic(deviceId?)` and `PushToTalkInput.start()` pass `{ deviceId: { exact: id } }`. On `OverconstrainedError` or `NotFoundError` they retry once with the default microphone, clear the choice and say the line of Requirement 14.4.
- Block party (J): RoomController switches the RealtimeKit microphone to the chosen device before enabling audio, if the SDK has a device setter. This is checked in the SDK types before coding. If there is no setter, J uses the default microphone (confirmed by the user on 2026-11-19), and the Talk panel shows the plain text "The Block party uses your default microphone" next to the selector (Requirement 14.7). RoomController exposes `canChooseMic: boolean` so the Talk panel knows which case applies.
- `<label for="mic-select">Microphone</label>` and `<select id="mic-select">` appear on the Setup page and in the Talk panel under the microphone buttons.
- While a channel is on, the select is disabled and a visible hint says "Stop talking to change the microphone." (Requirement 14.6).

## F6 Permission listener (Requirement 15)

- `watchMicPermission(fn)` in `mic-check.ts` queries the PermissionStatus once, adds a `change` listener and returns a remover (Requirement 15.3).
- SetupFlow runs `checkMic()` on each change (Requirement 15.1).
- StoreSession: when the state is no longer `granted`, it ends the call, leaves the voice chat and calls `onMicLost()`, which opens the Setup page with the reason (Requirement 15.2).

## F8 "One moment." (Requirement 16)

- `ShopperAgent.#withInterim(connection, work)` wraps `classifyAnswer` and `classifyAllergyChange` inside `#decide`. It is an async generator that yields at most one line and then returns the result.
- `this.#timers.once("interim:<connection id>", INTERIM_MS, ...)` with `INTERIM_MS = 3000` only sets a flag. The generator yields "One moment. " once if the flag is set and nothing was yielded yet this turn (Requirements 16.1, 16.2).
- The code carries the comment `// cost-cap: INTERIM_MS (3 s), one-shot; cleared in finally, onCallEnd and onClose` (Requirement 16.3).
- The timer is cleared in `finally` (success, error, timeout and abort) and in `onCallEnd` and `onClose` (Requirements 16.4, 16.5).

## F9 Bare "yes" (Requirement 17)

- `isBareYes(text)` is true when the whole utterance, after trimming punctuation, is a yes word or phrase ("yes", "yeah", "yep", "sure", "okay", "ok", "yes please", "sure thing") with no product or number words.
- In `#decide`, after the pending branch and before the model turn, when nothing is pending and the utterance is a bare yes:
  - 0 recent products: nothing changes (Requirement 17.4).
  - Exactly 1 recent product: a pending `cart_change` to add quantity 1. The reply comes from `questionFor`, with any allergy warning first (Requirement 17.2).
  - 2 or more recent products: a pending choice with the first 3. The reply comes from `questionFor` (Requirement 17.1).
- The model column for this turn is "none (code)".
- The cart changes only through the existing pending path after a yes (Requirement 17.3, ADR002).
- Replies pass through the Speech_Rewriter in `beforeSynthesize` (Requirement 17.5).

## F10 Level meter (Requirement 18)

- The snapshot carries `level`, from 0 to 1, while the shopper talks.
- While `stage === "recording"`, the Talk panel shows `<meter id="mic-level" min="0" max="100">` and a plain text label: "Microphone level: good" above 0.15, "Microphone level: low" above 0.03, otherwise "Microphone level: silent" (Requirements 18.1, 18.2).
- The label is not a live region (Requirement 18.3).
- The meter stops with recording and when the tab is hidden, because the input stops sending levels. No new timer is added (Requirements 18.4, 18.5).

## F11 Setup drawings and details (Requirement 19)

- Six SVGs in `public/setup/`: `os-privacy-microphone.svg`, `browser-permission-prompt.svg`, `connect-microphone.svg`, `close-other-apps.svg`, `check-mute-and-input.svg`, `reload-browser.svg`.
- The drawings use generic window shapes and plain words, with no OS or browser logos (Requirement 19.2), and only declared colors (Requirement 19.3).
- `fixFor(problem, platform, detail)` returns `{ title, steps, drawing, detail }` for all six causes (Requirement 19.1). The image alt text is the joined steps, as today.
- `<details className="tech-details"><summary>Technical details</summary><code>{name}: {message}</code></details>` gives native keyboard handling and open or closed state (Requirements 19.4, 19.5).

## F12 Focus and clean login (Requirement 20)

- Setup: `usePageHeading("Microphone check - Virtual Mart")` focuses the h1 at first mount (Requirement 20.1). The primary-button focus effect runs only after the first step change, guarded by a `useRef` flag (Requirement 20.2).
- Login (Requirement 20.3): the server sets a second cookie, `vm_signed_in=1`, in `startSession`. It is not HttpOnly, uses SameSite=Lax, has the same lifetime as `vm_session` and holds no secret. `endSession` clears it. `api.session()` returns `{ ok: false }` at once when the cookie is missing, so a signed-out browser never calls `/api/session`.
- Why not answer "200 with ok:false": Requirement 20.4 keeps 401 for unauthenticated API calls, and other routes and worker tests rely on it.
- A stale flag after the session expires causes one 401, only for a user who was signed in before. This is acceptable.

## Cost caps (Requirement 21)

| Item | Owner | Cap | Cleared by |
|---|---|---|---|
| Interim line | ShopperAgent TimerRegistry | 3 s, one-shot | `finally`, `onCallEnd`, `onClose` |
| Private room voice | Existing `joinRoom` alarm | Room end, at most 1 hour | `endRoomVisit`, leave, move |
| Private room hour | Registry | Read from the clock, no timer | Not needed |
| Dashboard clock and reopen notice | Existing caps | Existing caps | Hidden tab, page close, dispose |
| Mic list | `devicechange` event | No timer | Dispose |
| Permission | `change` event | No timer | Dispose |
| Meeting creation | Worker create route | Once per creator ever, at most 15 | Not needed |
| Public area meetings (`area_meetings`) | Worker public route | Once per curated area ever, at most 11 | Not needed |
| Leave after J release (`ROOM_AFTER_RELEASE_MS`) | RoomController TimerRegistry | 2 s, one-shot | `cancelPendingLeave()`, `hold()`, `leave()` |
| Server removal from the voice chat | ShopperAgent `leaveRoom(visit)` on `POST /api/room/leave`, and `closeIdleConnections()` | RealtimeKit `kick()`, one call, never retried | Not needed |

The cost-auditor runs before and after each deploy (Requirements 21.4, 21.5).

## Error handling

| Case | Shown and spoken | Next step |
|---|---|---|
| Code in neither form | "Enter a Canadian postal code like M5V 2T6 or a US ZIP code like 94103." | Focus the code field |
| Code outside Ontario or California | "Only Ontario and California postal codes are supported for now." | Focus the code field |
| Name length | "Room names are 3 to 40 characters." | Focus the name field |
| More than 4 invitees | "You can invite up to 4 people when you create a room." | Focus the invite field |
| Creator already has a private room | "You already have a private room open. It ends at <time>." | Focus that room's card |
| Checked out elsewhere | "You checked out in <room>. You can join another room after <time>." | None |
| Not invited | "Invite only: ask <creator> to add your username." | None |
| Meeting creation failed | "The private room could not be created. Try again in a minute." | The form stays open |
| Chosen mic gone | "Your chosen microphone is not connected. Using the default microphone." | The selector shows Default |
| Permission revoked in the store | The Setup page explains the fix | Open the Setup page |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system. It is a formal statement about what the system should do. Properties are the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

All properties use fast-check with at least 100 runs. Generators produce arbitrary values: usernames, allowlists, room states, product lists and code spellings (Requirement 23.6). Each property is run once against a deliberately broken version of the code before it is accepted, as in the 2026-11-11 mutation study. Each test is tagged **Feature: phase3-addons, Property N: <title>**.

| # | Property | Requirements | Vitest project |
|---|---|---|---|
| P1 | Code normalization | 1.1-1.5, 23.1 | unit |
| P2 | Distance and map markers | 8.4, 8.5, 23.2 | unit |
| P3 | Room rules over operation sequences | 4.5, 5.3, 5.6, 6.1, 6.3, 7.2, 23.3 | worker |
| P4 | Bare "yes" | 17.1-17.4, 23.4 | unit |
| P5 | Theme phrases | 10.4, 23.5 | unit |
| P6 | Theme palette contrast | 10.7-10.9 | verify |

### Property 1: Code normalization

For any spelling of a valid Canadian postal code (any case, with or without one space or dash between the halves, with surrounding spaces), `normalizeAreaCode` returns the same "A1A 1A1" result. For any valid result, normalizing it again returns the same result. For any ZIP+4 code, the result is its first 5 digits. For any random string that is in neither form, the result is `null`.

**Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 23.1**

### Property 2: Distance and map markers

For any points a and b, `distanceKm(a, a)` is 0 and `distanceKm(a, b)` equals `distanceKm(b, a)`. For any center inside the Ontario or California bounding box, the N, S, E and W points from `destinationPoint(center, bearing, 10)` are 10 ± 0.1 km from the center.

**Validates: Requirements 8.4, 8.5, 23.2**

### Property 3: Room rules over operation sequences

For any sequence of create, allow, enter, move, leave and checkout calls by arbitrary usernames, the Registry keeps these rules after every step: each username is in at most one place; no room has more than 5 members; a username not on a private room's allowlist is never admitted to it; `allowInPrivateRoom` never changes `room_members`; a checked-out place blocks entry to other rooms until its hour ends; and each creator has at most one active private room.

**Validates: Requirements 4.5, 5.3, 5.6, 6.1, 6.3, 7.2, 23.3**

### Property 4: Bare "yes"

For any list of recent products and any bare "yes" utterance with nothing pending, the cart is unchanged after the turn, and the kind of reply depends only on the count of recent products: 0 gives no change, 1 gives a pending add of quantity 1, and 2 or more gives a pending choice of the first 3.

**Validates: Requirements 17.1, 17.2, 17.3, 17.4, 23.4**

### Property 5: Theme phrases

For any light-mode or dark-mode phrase from the accepted set, with any surrounding filler words and punctuation, `themeTalk` returns the matching theme. For any generated shopping request, `themeTalk` returns `null`.

**Validates: Requirements 10.4, 23.5**

### Property 6: Theme palette contrast

For any color pair declared in either theme on any page, the measured contrast meets its declared threshold: AA for text, 3:1 for `ui` pairs, with a warning below 7:1 for `body` pairs. The a11y script checks this in `pnpm run verify`.

**Validates: Requirements 10.7, 10.8, 10.9**

## Testing strategy

- Unit and worker tests: the six properties above, plus one example test per refusal message. `pnpm run verify` passes.
- Online tests on the live site use test usernames that hold no checked-out place (Requirement 24.4). Output goes to `.spike-out/` (Requirement 24.3).
  - New `scripts/e2e/private-room.mjs`: create a room, an invitee enters, a non-invitee is refused, move, and the one-room rule.
  - `store-ui.mjs`: the theme toggle, 30 products and the Block party link.
  - `a11y-scan.mjs`: Login, Setup, Dashboard (with and without a private room), Store and Checkout, each in both themes; setup h1 focus.
  - `check-live.mjs` after each deploy (Requirement 24.1).
- Agents: the cost-auditor runs before and after each deploy and reads usage through the observability MCP. The a11y-reviewer walks login, setup, the dashboard, store and checkout by keyboard in both themes. The user turns the Chrome DevTools MCP off before VoiceOver tests (PRD01 D68).
- The user checklist gets a new section: private rooms on two laptops, light and dark mode on every page with VoiceOver and NVDA, and the mic selector with a headset.

## Docs sync (Requirement 25)

- PRD01: geocoding scope (Ontario and California, in code), AI Search dropped, private rooms, light and dark mode on every page, the 30-product catalog, and each data licence.
- ADR001: tech stack rows for the area table and its sources, per-creator meetings, and the interim timer in the cost rules.
- No edits under `.kiro/evidence/`.

## Decisions confirmed by the user (2026-11-19)

1. A private room lives one hour from creation, then closes (Requirement 4.7).
2. Non-invitees see an "Invite only, created by <name>" card (Requirement 5.8).
3. Allowlists accept any valid username (Requirement 5.1).
4. Room names are 3 to 40 characters (Requirement 4.3).
5. Light and dark mode are available on every page (Login, Setup, Dashboard, Store and Checkout); dark is the default and the remembered choice applies everywhere (Requirement 10).
6. The catalog uses the 9 categories listed in F3; "Dairy" stays, and no existing product moves.
7. The level meter covers the store assistant channel only.
8. At most 4 invitees at creation, so the room holds 5 with the creator (Requirements 4.2, 4.9).
9. If the RealtimeKit SDK cannot choose a microphone device, J uses the default microphone and the Talk panel says so (Requirement 14.7).
10. Removing a username from an allowlist is out of scope; rooms lapse at the end of their hour.
