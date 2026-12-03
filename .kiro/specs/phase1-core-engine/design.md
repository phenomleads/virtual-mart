# Design Document

## Overview

Phase 1 is one Cloudflare Worker (Hono) that serves a React 19 single-page app and routes to two Durable Object classes, plus one D1 database and one RealtimeKit app. It implements requirements.md (Requirements 1-17) and reuses code proven in spikes 01, 02b and 03 after a review pass (D19).

Main ideas:
- One ShopperAgent Durable Object per username holds that user's store assistant, cart, allergies and conversation in its own SQLite storage (D45). At most 15 usernames (D66, was 10), so at most 15 ShopperAgents; 2 tabs per username share one (20 people).
- One Registry Durable Object holds the list of usernames, open-tab counts and failed-login counts.
- D1 holds shared, read-only data: the 10-product catalog with Canadian Nutrient File nutrition and allergens.
- RealtimeKit holds one default chat room (at most 10 people).
- Every connection and room session has a hard time limit on both browser and server (D33, D37, D46, D47).

## Architecture

```mermaid
flowchart LR
  B[Chrome page: React app] -- HTTPS login, catalog, room token --> W[Worker: Hono routes]
  B -- WebSocket voice + state --> S[ShopperAgent DO per username]
  W --> R[Registry DO: usernames, tabs, failed logins]
  W --> D[(D1: catalog, allergens)]
  S --> D
  S --> AI[Workers AI: Flux STT, gemma / glm, Aura TTS]
  W -- mint join token --> RTK[RealtimeKit: default chat room]
  B -- WebRTC audio --> RTK
  SS[(Secrets Store)] --> W
```

Secrets (site password, Cloudflare API token) come from Cloudflare Secrets Store bound to the Worker; locally from .env.local (D44).

## Components and Interfaces

### Worker (Hono)

| Route | Purpose | Requirement |
|-------|---------|-------------|
| POST /api/login | site password + username; sets a signed session cookie (30 days) | 1.1, 1.2, 1.9, 15.x |
| POST /api/logout | clears the cookie | Q15 |
| GET /api/catalog | the 10 products from D1 | 9.x |
| POST /api/room/token | mints a RealtimeKit join token for the default room; refuses when 10 are in it | 10.3, 10.11, 10.12 |
| /agents/shopper-agent/:username | WebSocket to the ShopperAgent DO (Agents SDK routing) | 6, 7, 8 |
| everything else | static React app (Workers assets) | 2-5, 11, 12, 16 |

Every /api and /agents request checks the session cookie first (1.3). The cookie holds only the username and an expiry, signed with an HMAC key from Secrets Store.

### ShopperAgent Durable Object (one per username)

Built with `withVoice(Agent)` from `agents/voice` (spike 02b server.ts).
- Speech: Flux STT with product keyterms; Aura TTS; `beforeSynthesize` runs the Speech_Rewriter ("per pound", "3 dollars and 49 cents").
- Request_Collector: `afterTranscribe` collects sentences while F is held, flushes 1.5 s after release (spike 02b fix 4).
- Turn_Handler: code turns first (cart read-out), then model turns with gemma (reasoning off), glm fallback once (Q28).
- Confirmation: while a proposal is pending, one small model call classifies the answer as yes, no, option N or unclear (D49); code applies it with the Cart_Reducer.
- Allergy profile: asked on first contact, saved in SQLite (Requirement 17).
- Rate counters: turns per hour stored in SQLite (Q1).
- Caps: one-shot timers per call (150 s server cap) and per connection (1 hour), all cleared on end (Requirement 15).

### Registry Durable Object (single instance)

Holds: usernames (max 15, D66), open tabs per username (max 2) and total (max 20), failed logins per IP (10 in 15 minutes). Touched only on login, tab open and tab close, so it sleeps almost all the time. No timers.

### Browser modules (React 19 + TanStack Router)

| Module | From spike | Job |
|--------|-----------|-----|
| SetupPage | 02b setup.ts, setup-ui.ts | three checks, cause-specific fixes, drawings |
| PushToTalkController | 01, 02b client.ts | F and J holds, 250 ms, first key wins, cues |
| PushToTalkInput | 02b ptt-input.ts | silence frames, mic while F held |
| RoomController | 03 room.ts | RealtimeKit Core SDK, queued mic calls, hear only while J held |
| PipelineDisplay | 02b index.html | stage (not announced), level, transcript, chat log, errors |
| GuidedTour | dropped 2026-11-07 (D61) | not built |

## Data Models

### D1 (shared, read-only at runtime)

```sql
CREATE TABLE product (
  id TEXT PRIMARY KEY, brand TEXT NOT NULL, name TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  unit TEXT NOT NULL, coupon_cents INTEGER NOT NULL DEFAULT 0,
  cnf_food_code INTEGER NOT NULL, keywords TEXT NOT NULL
);
CREATE TABLE product_allergen (product_id TEXT, allergen TEXT, PRIMARY KEY (product_id, allergen));
CREATE TABLE product_warning (product_id TEXT, warning TEXT);
```
Allergens use one fixed list: dairy, gluten, peanut, tree_nuts, egg, soy. Nutrition values come from the Canadian Nutrient File (OGL-Canada); the attribution line is shown on the store page (9.3).

### ShopperAgent SQLite (per username, kept 30 days)

```sql
CREATE TABLE cart_line (product_id TEXT PRIMARY KEY, quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20));
CREATE TABLE allergy (allergen TEXT PRIMARY KEY);
CREATE TABLE profile (key TEXT PRIMARY KEY, value TEXT); -- allergies_asked, last_seen
CREATE TABLE pending (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT, unclear_count INTEGER);
CREATE TABLE usage (hour TEXT PRIMARY KEY, turns INTEGER, room_joins INTEGER);
```
Conversation history is the voice mixin table (`maxMessageCount`). Money is whole cents everywhere. The same product always merges into one cart line.
Retention: when the DO wakes, rows older than 30 days are deleted (no timer needed).

### Chat room
One RealtimeKit meeting created once at deploy; its id lives in Worker config. Preset `vm_voice_chat` (AUDIO_ROOM). Transcripts kept 1 day (deletion method: design task, D46).

## Key flows

### Store assistant turn

```mermaid
sequenceDiagram
  participant M as Margaret (browser)
  participant S as ShopperAgent DO
  participant AI as Workers AI
  M->>M: hold F 250 ms, speak "store assistant enabled"
  M->>S: start_call (if none), ptt_down, audio frames
  S->>AI: Flux STT (sentences collected, no turn)
  M->>S: F released: end_of_speech, ptt_up
  S->>S: wait up to 1.5 s, join sentences
  S->>M: va_utterance (joined text)
  M->>S: text_message
  S->>M: "Let me check." (TTS)
  S->>AI: gemma with cart, allergies, search results
  S->>M: reply or code-written yes/no question (TTS)
```

### Confirmation (D49)

1. A proposal tool stores `pending` and ends the model turn; code writes the question.
2. Next request: one small model call returns exactly one of `yes | no | option:N | unclear` (structured output, schema-checked).
3. Code acts: yes -> Cart_Reducer; no -> clear pending; option:N -> new yes/no question; unclear -> repeat, and after 2 cancel (Q23).
4. A yes with no pending proposal after a product list becomes a numbered options question (8.9).

### Allergy profile (Requirement 17)

First turn with `allergies_asked` unset: the assistant asks, the model extracts allergens from the fixed list, code saves them after a yes. Every product description includes "contains peanut - you said you are allergic to peanut" when a saved allergy matches, and proposals for that product carry the warning before the question.

## Time limits (caps)

| What | Browser | Server | Cleared on |
|------|---------|--------|-----------|
| F hold | 30 s | - | release |
| J hold | 10 min (D64) | - | release |
| Voice call after release, no reply | 15 s | - | reply |
| Voice call after reply | 20 s | - | next F hold |
| Voice call total | 120 s | 150 s (forceEndCall) | call end |
| ShopperAgent connection | close when tab hidden or computer sleeps | close after 1 hour | socket close |
| Idle store tab (no key or click) | pause after 30 min | close after 31 min without use; 1-hour check at 61 min (one-shot alarms, D62) | key press or click; last tab closes |
| Chat room idle (no J) | 10 min | - | J hold |
| Chat room total | 20 min (since 2026-11-09: the room's end, at most 1 hour, phase 2 Addendum A) | 20 min (since 2026-11-09: one-shot alarm at the room's end removes participant; kick at once on leaving or changing rooms) | leave |
| Room clock and reopen notice (phase 2 Addendum A) | one-shot minute ticks and one notice, stop at the room's end (at most 1 hour) | - (room state worked out when read, no alarm) | pause, hidden tab, page close |
| Transcript | - | delete after 1 day | - |
| Pending I/O after the client is gone | - | none: flag `durable_object_io_tasks_do_not_prevent_eviction` (D59) | - |

Rules (D37): only one-shot `setTimeout`; no `setInterval`; no alarms that reschedule themselves; every timer id kept in a map and cleared in the matching end handler. Sleep is detected with the Page Lifecycle `freeze` and `visibilitychange` events.

## Error Handling

| Error | Shown and spoken | Next step |
|-------|------------------|-----------|
| Speech-to-text lost | I lost my connection to hear you. | Hold F to try again. |
| Microphone taken away | Your microphone stopped working. | Back to setup |
| Both models failed | Sorry, I could not answer that. Your cart is unchanged. | Hold F to try again. |
| Chat room full | The chat room is full (10 people). | Try again later. |
| Chat room limit reached | You left the chat room after 20 minutes. | Hold J to rejoin. |
| Rate limit | You have used the store a lot this hour. | Wait a few minutes. |
| Too many wrong passwords | Too many attempts. | Try again in 15 minutes. |
| Store full (15 usernames, D66) | The store is full. | Use an existing username. |

Connection states shown: Connecting, Connected, Reconnecting, Offline (Q25).

## Correctness Properties

### Property 1: Cart changes only after a yes
For any cart, pending proposal (or none) and classified answer, the Cart_Reducer returns the cart unchanged unless the proposal is a cart change and the answer is yes, in which case exactly that change is applied.
**Validates: Requirements 8.10, 8.11**

### Property 2: Cart invariant
For any sequence of confirmed changes from an empty cart, every line is a catalog product with quantity 1-20, one line per product, and the total equals the sum of price_cents x quantity.
**Validates: Requirements 8.12, Q22**

### Property 3: No invented products
For any model output, every product shown or proposed matches a catalog row with the same name and price.
**Validates: Requirements 9.7**

### Property 4: Allergy warning always comes first
For any product and saved allergy list, a proposal for a product containing a saved allergen always includes the allergen warning before the yes/no question.
**Validates: Requirements 17.3, 17.4**

### Property 5: Speech_Rewriter is stable
For any string, rewriting twice equals rewriting once; the result has no "$" and no whole-word "lb"; strings without money or units are unchanged.
**Validates: Requirements 7.9**

### Property 6: F and J never both active
For any sequence of key events, at most one Hold is active, and it is the key pressed first.
**Validates: Requirements 5.10**

### Property 7: Room mic matches J
For any sequence of J presses and releases, once the queued mic calls finish, the mic is on exactly when J is held.
**Validates: Requirements 10.7, 10.8**

### Property 8: No leaked timers
For any sequence of call start, request, release and call end events, no timer is pending once no call is open.
**Validates: Requirements 15.2, 15.3**

### Property 9: Sessions are isolated
For any two usernames, a cart change for one never changes the cart of the other.
**Validates: Requirements 1.5**

## Testing Strategy

- Property-based tests (fast-check, run with Vitest) for Properties 1-9, all required (K5, 2026-11-06). Pure logic (Cart_Reducer, Speech_Rewriter, key state machine, mic queue, timer registry) is written as plain functions so properties need no network; they run in the `unit` project (Node). Each property is checked once against a deliberately broken implementation to prove it can fail (r02 P3); counterexamples are recorded in .kiro/evidence.
- Worker integration tests run inside the Workers runtime with @cloudflare/vitest-plugin (`worker` project, `remoteBindings: false`, so tests never call paid remote services).
- Static checks in `pnpm run verify`: oxlint (jsx-a11y), cost-guard script (COST-1 to COST-6), vm-voice-a11y script (VA-1 to VA-6).
- Model evals: the spike 02 harness (10 requests x 3 repeats) extended with allergy and confirmation cases; run against Workers AI before each deploy; target 30/30.
- Voice end-to-end: the spike 02b synthetic speech test (macOS `say` audio to the deployed Worker) for the F-release flow.
- Durable Object cost check after each deploy: GraphQL `durableObjectsPeriodicGroups` duration recorded in .kiro/evidence (D37).
- Manual: VoiceOver on macOS Chrome; Chrome on Windows by the user once code runs (Q30).

## Risks and checks during the build

- RealtimeKit "remove participant" API and join-token expiry: confirm in the docs before building the 20-minute server cap (Q5).
- RealtimeKit transcription: confirm it can run on our voice preset, its cost with mics off, and how to delete transcripts after 1 day (Q6).
- Idle Store_Page: measure one hour of Durable Object duration with a tab open and idle (Q7).
- Answer classification (D49) adds one model call per answer turn: measure the added time.
- Fresh RealtimeKit preset `vm_voice_chat` (the spike preset was `vm_voice_friend`).

Tech stack and versions: ADR001 "Tech stack".
