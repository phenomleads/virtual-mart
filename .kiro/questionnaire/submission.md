# Elevator Pitch

**Virtual Mart: A Frankenstein voice-first grocery store stitching an AI assistant, live WebRTC neighborhood "Block party" chat rooms, OS screen readers, and public census/nutrition data into one accessible store where seniors, disabled and visually impaired shoppers can shop while saving on delivery fees.**

---

# About the project

> **Submission Category:** **Frankenstein**
> **Bonus Categories:** **Best Startup Project**, **Best Demo**, **Bonus Blog Prize**, **Social Blitz Prize**
>
> **Works only in desktop Google Chrome (macOS or Windows).** Other browsers are not supported. Screen readers: VoiceOver on macOS, NVDA on Windows.
>
> **Open datasets used:** Health Canada **Canadian Nutrient File 2015** (Open Government Licence - Canada; nutrition for every product) · Statistics Canada **2021 Census Forward Sortation Area boundary file** (Open Government Licence - Canada; 520 Ontario postal areas) · US Census Bureau **2024 ZIP Code Tabulation Area Gazetteer** (public domain; 1,802 California ZIP areas).

## Inspiration

Every winter in Ontario, freezing rain and ice turn a simple grocery run into a serious fall hazard for seniors and people with mobility or vision impairments. According to **Statistics Canada's *2022 Canadian Survey on Disability** ([The Daily, Dec. 1, 2023](https://www150.statcan.gc.ca/n1/daily-quotidien/231201/dq231201b-eng.htm)), **27% of Canadians aged 15 and older (8.0 million people)** live with at least one disability limiting daily activities—rising to **40% among seniors aged 65 and older**, led by pain-related (68%), mobility (63%), and flexibility (59%) conditions. Surveillance data from the **Public Health Agency of Canada** ([*Seniors' Falls in Canada*](https://www.canada.ca/en/public-health/services/publications/healthy-living/seniors-falls-canada-second-report.html)) shows that **20% to 30% of Canadian seniors fall each year**, accounting for **85% of all injury-related hospitalizations** among older adults. Meanwhile, the **CNIB (Canadian National Institute for the Blind)** reports an estimated **1.5 million Canadians** living with sight loss and over **5.5 million** more with sight-threatening eye conditions ([CNIB, *Blindness in Canada*](https://www.cnib.ca/en/sight-loss-info/blindness/blindness-canada)).

Online grocery delivery was supposed to solve that problem, yet in practice it fails the exact people who need it most for three compounding reasons:

1. **Cost:** Delivery and service fees routinely add $10 or more to small household orders, penalizing seniors living on fixed incomes.
2. **Accessibility & Compliance Risk:** Modern grocery sites are dense visual grids packed with pop-ups, unlabeled controls, dynamic price badges, and shifting layouts that are exhausting or unusable with macOS VoiceOver, Windows NVDA, or keyboard-only navigation. Beyond excluding shoppers, inaccessible storefronts create serious legal exposure: in Ontario, the ***Accessibility for Ontarians with Disabilities Act, 2005* (AODA)** Integrated Accessibility Standards Regulation ([O. Reg. 191/11, s. 14](https://www.ontario.ca/laws/regulation/110191#BK15)) mandates **WCAG 2.0 Level AA** compliance for covered organizations, while in the United States, **ADA Title III** ([42 U.S.C. § 12182; U.S. DOJ 2022 Web Accessibility Guidance](https://www.ada.gov/resources/web-guidance/)) paired with California's ***Unruh Civil Rights Act*** (`Cal. Civ. Code § 51`, carrying **\$4,000 minimum statutory damages per violation** plus attorneys' fees) fuels thousands of e-commerce digital-accessibility lawsuits every year against retailers whose product grids and checkouts fail screen-reader users.
3. **Isolation:** Walking into a neighborhood store used to be social. Clicking through an e-commerce checkout alone strips away every human conversation from the errand.

My design was also directly informed by the **VERSE** accessibility study (*ASSETS 2019*, University of Waterloo, [ACM DOI: 10.1145/3308561.3353797](https://dl.acm.org/doi/10.1145/3308561.3353797)), which surveyed 53 legally blind users and demonstrated a critical tension: conversational voice assistants feel natural and fast, but struggle with deep catalog browsing and persistent overviews; screen readers give precise structural control, yet are tedious for repetitive tasks. Combining *both* modalities—without letting them talk over each other—unlocked dramatically better independence.

That insight sparked a **Frankenstein** challenge: *what if I stitched together technologies that normally fight each other—a streaming push-to-talk AI voice pipeline, a real-time multi-person WebRTC neighborhood voice room with live transcription, strict OS screen-reader orchestration, deterministic code-enforced cart safety, zero-cost government nutrition and census datasets, and stateful edge computing—into a single, calm, joyful grocery store for everyone?*

---

## What it does

**Virtual Mart** is a voice-first, keyboard-first, gamified 2D grocery store built for blind, low-vision, and sighted shoppers alike—**one unified store for everyone**, with no stripped-down "blind mode" second-class interface.

### 1. Unified Neighborhood Rooms & Shared Delivery ("Block party")

- **Mandatory Delivery Address + Closest Hub Suggestion (Toronto & San Francisco Only):** Virtual Mart operates in **Toronto (Ontario)** and **San Francisco (California)**. On the Dashboard, shoppers pick their region in **Step 1**, review or edit a **pre-filled sample street address and postal/ZIP code** in **Step 2** (`123 Queen St W, Apt 4B` / `M5H 2M9` for Toronto, accepting both 3-character FSAs like `M5V` and 6-character postal codes like `M5H 2M9`; `450 Hayes St, Apt 2A` / `94102` for San Francisco), and confirm the **closest supported neighborhood hub** in **Step 3** (computed server-side at \$0 geocoding cost across 6 Toronto hubs — `M5V`, `M4E`, `M2N`, `M1P`, `M9A`, `M9V` — and 5 San Francisco hubs — `94103`, `94110`, `94122`, `94123`, `94132`). Street addresses stay strictly private inside the shopper's own Durable Object (never broadcast to neighbors), while saving the hub unlocks the store and locks room creation to that delivery hub.
- **On-Demand Public Rooms Tab with 10 km Overlap Guard:** Before confirming an address, all 6 Toronto (or 5 San Francisco) hub cards appear as a live preview. Once the shopper confirms their address, the **Public rooms** and **Private rooms** tabs unlock and rearrange all city hub cards closest-first around the shopper's saved hub (pinned as **Card #1** with a 1-click **Enter** button). To keep delivery consolidation meaningful, the server checks Haversine distance and merges/guards duplicate public rooms within **10 km** of an already-open public room.
- **Invite-Only Private Rooms Tab with `+ Create` Card & 10 km SVG Map:** Selecting the **Private rooms** tab shows only private rooms the shopper created or was invited to (uninvited private rooms are completely hidden from strangers), alongside a **`+ Create a private room`** card (3–40 characters, up to 4 invited usernames, max 1 active private room per creator). Every room card displays an accessible, pure-SVG **10 km radius map** (`RadiusMap.tsx`, zero map tiles or paid map APIs) with N/S/E/W markers and a 0–5–10 km scale bar.
- **1-Hour Batch Window & Penny-Exact Delivery Fee Split:** A room's 1-hour clock starts when the first shopper enters (ending on the whole minute) and closes to new arrivals during the final 10-minute *Last Call*. When the hour ends, all checked-out orders dispatch together and the **\$10.00** delivery fee splits evenly across every checked-out neighbor ($n \in \{1, \dots, 5\}$):

  $$
  q = \left\lfloor \frac{F}{n} \right\rfloor, \qquad r = F \bmod n, \qquad s_i = q + \mathbf{1}_{i \le r} \quad (F = 1000\text{ cents})
  $$

  This guarantees exact whole-cent accounting ($\sum_{i=1}^{n} s_i = F$) and at most a 1-cent difference between neighbors ($|s_i - s_j| \le 1$). Shoppers can also always opt to deliver alone for \$10.00.

  **Split rule:** $n$ counts **orders placed** in the room's hour, not people in the room, so a neighbor who joins but never orders does not lower anyone's fee. Until the hour ends, a room order's delivery is **tentative** (shown at checkout as "up to \$10.00"); at the hour's end each share and total become **final**, and the shopper is charged the final price. "Your orders" on the Dashboard reloads at that moment to show it.

### 2. Two Tactile Push-to-Talk Voice Channels (Hold **F** and Hold **J**)

Home-row keys **F** and **J** carry physical raised bumps on standard keyboards, letting blind and low-vision shoppers locate both channels purely by touch (paired with large gold and blue press-to-talk toggle buttons for mouse/tap users):

- **Hold F — Private Store Assistant:** Opens a private streaming voice turn to your per-user **ShopperAgent**. Hold **F** for as long as you need (up to 30 s, including 5–10 second thinking pauses—releasing **F**, not speech pauses, ends the request). The assistant searches the 30-product catalog, reads prices and coupons in natural spoken English (`"$3.49/lb"` becomes `"3 dollars and 49 cents per pound"`), answers nutrition questions directly from the **Health Canada Canadian Nutrient File (CNF 2015)**, checks your saved allergies, switches Light/Dark mode by voice, and helps you place orders.
- **Human-in-the-Loop Cart & Allergy Safety:** The LLM **cannot** mutate your cart or allergy profile. It only has read and proposal tools; deterministic TypeScript code writes the exact yes/no confirmation question, names every matching saved allergen *before* asking, and updates the cart inside one pure `Cart_Reducer` only after an explicit `"yes"`. Ambiguous requests (like `"add tomatoes"`) automatically become numbered options; a bare `"yes"` right after viewing search results deterministically converts into a single-item confirmation or numbered choice in code.
- **Hold J — Live "Block party" Neighborhood Voice Room:** Connects to your room's audio-only WebRTC voice chat with live transcription. Holding **J** opens your microphone *and* unmutes your neighbors; releasing **J** mutes your microphone *and* silences room audio so background chatter never interferes with the store assistant or screen reader. Everything spoken in the room is preserved in a server-reconciled **Block party transcript** alongside room members and checked-out order visibility.
- **Strict Acoustic Exclusion:** **F** and **J** are mutually exclusive (first key held wins), ignored during 250 ms accidental taps, ignored inside text fields, ignored with `Ctrl`/`Alt`/`Cmd`/`Shift`, and automatically released on macOS `Command` (`Meta`) chords so OS-swallowed `keyup` events can never leave a microphone stuck open.

### 3. Screen-Reader-First Accessibility & Visual Polish

- **One Unified 16:9 Gamified 2D Store:** A fixed 1920×1080 three-column layout (**Talk**, **Products**, **Your Cart**) scales uniformly to any window size via CSS transform without turning text into an image:

  $$
  s = \min\!\left(\frac{W}{1920}, \frac{H}{1080}\right)
  $$

  The live DOM, text selection, keyboard focus order, and accessibility tree remain completely intact at every viewport size.
- **Zero Overlapping Voices:** A single `StatusAnnouncer` owns every ARIA live region in the entire application (`VA-1`). On the Store page, it stays completely silent while **F** or **J** is held or the assistant is speaking, then emits one concise status line afterward. On the Dashboard, announcements route exclusively through the OS screen reader (no colliding browser TTS), so rapid `Tab`, `Shift+Tab`, and arrow-key movement cancels old speech cleanly on both macOS VoiceOver and Windows NVDA. When the Dashboard loads, the screen reader reads one greeting in its own voice ("Please update your delivery address and choose a room, so you can share the delivery fee with neighbors, before you go shopping in the store"), while the page itself stays silent and never speaks through the browser.
- **Keyboard & Screen-Reader Navigation Everywhere:** Dashboard city selection supports `ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`/`Home`/`End`; Step 2 (postal/ZIP code) and Step 3 (Public vs. Private) use clean labeled `<select>` dropdowns inside a dedicated always-visible scroll container; `Escape` closes forms cleanly and restores focus; Cart lines support arrow-key navigation; and a visually-hidden-until-focused *"Skip to neighborhood rooms"* link sits at the top of the Dashboard.
- **Dark & Light Mode Across Every Screen (98 Checked Contrast Pairs):** Every page (Login, Setup, Dashboard, Store, Checkout) ships with a persistent `ThemeToggle` (and voice switching via `"switch to light mode"` / `"switch to dark mode"`). Every foreground/background pair is declared in `src/client/styles/tokens.css` and statically verified using the WCAG 2.1 relative-luminance formula:

  $$
  L = 0.2126 R + 0.7152 G + 0.0722 B, \qquad C = \frac{L_{\max} + 0.05}{L_{\min} + 0.05}
  $$

  All 98 pairs pass WCAG AA ($\ge 4.5:1$ text, $\ge 3:1$ UI controls/focus rings/SVG map lines), with body text pairs audited against a **7:1 WCAG AAA** target. Every state (allergy warnings, active coupons, selected tabs, active voice channels, full rooms) uses explicit words and shapes alongside color.
- **Permission-Driven Pre-Join Microphone Setup:** New users complete a 2-step accessible mic check (permission check + user-controlled record-and-playback proof that verifies both mic and speakers), complete with 8 custom zero-trademark failure illustrations (`public/setup/*.svg`), a closed `<details>` *"Technical details"* panel for helpers, a live `#mic-level` meter, and a **Microphone selector** (`#mic-select`) on both Setup and Store. Returning users skip Setup automatically unless mic permission is missing or revoked mid-session (monitored live by `watchMicPermission`), with a manual *"Test microphone"* link always available.
- **30-Product Open-Data Catalog:** 30 fictional-brand products across 9 categories, 12 automatic coupons expiring in early 2027 (past judging), real per-100 g nutrition from Health Canada's **CNF 2015**, and complete coverage of all **12 Health Canada priority allergens** (`peanuts`, `tree nuts`, `sesame`, `milk`, `eggs`, `fish`, `crustaceans and molluscs`, `soy`, `wheat`, `mustard`, `gluten sources`, `sulfites`).

---

## How I built it

Virtual Mart is a full-stack edge application written in **TypeScript 5.9**, stitching six distinct subsystems into a single **Cloudflare Worker** deployment:

### Architecture Overview

- **Frontend (`src/client/`):** React 19, TanStack Router (file-based routes: `/login`, `/dashboard`, `/setup`, `/`), Vite 8 with `@cloudflare/vite-plugin`, custom `Stage` 16:9 scaler, `AudioWorklet` (`ptt-capture.worklet.ts`) + `PushToTalkInput` streaming 16 kHz PCM, `PushToTalkController`, `RoomController`, and a single `StatusAnnouncer`.
- **Edge API & Security (`src/server/index.ts`, `session.ts`, `password.ts`, `admin.ts`):** Hono on **Cloudflare Workers**. HMAC-signed `HttpOnly` session cookies (`vm_session`) paired with a non-secret `vm_signed_in=1` flag (so signed-out visits to `/login` log 0 console errors while `/api/session` strictly returns `401`), IP brute-force lockout (10 bad passwords / 15 min), and production secrets stored in **Cloudflare Secrets Store** (`VM_SITE_PASSWORD`, `VM_SESSION_KEY`, `VM_RTK_API_TOKEN`, `VM_ADMIN_TOKEN`), with an explicit `secrets.required` allowlist in `wrangler.jsonc` so local developer tokens can never leak into Worker runtime env.
- **Per-User Stateful Voice Agent (`src/server/shopper-agent.ts`):** One **Cloudflare Durable Object** (`ShopperAgent`) per username using `withVoice(Agent)` from the Cloudflare Agents SDK (`agents/voice`), backed by per-object SQLite storing the cart, allergy profile, conversation history, pending proposal, rate counters, and 30-day order history.
- **Voice AI Pipeline (`src/server/assistant/`):**

  1. **STT:** Cloudflare Workers AI **Deepgram Flux** (`@cf/deepgram/flux`) with product keyterms. A server-side `Request_Collector` in `afterTranscribe` buffers sentences while **F** is held and flushes the joined utterance up to 1.5 s after key release.
  2. **Deterministic Fast Paths (0 LLM Calls):** Cart read-outs, theme voice commands, allergy read-backs, bare `"yes"` follow-ups, and final cart mutations run purely in TypeScript.
  3. **LLM Turn & Confirmation (`turn.ts`, `classify.ts`, `models.ts`):** A 26B-parameter open-weights MoE instruction model on Cloudflare Workers AI with hidden reasoning disabled (`reasoningEffort: null`, cutting latency from 7.2 s down to 1.8 s median inside Cloudflare at 60/60 eval accuracy) and **`glm-4.7-flash`** as a bounded single fallback. Code guards (ambiguity guard, empty-reply guard, cart-claim guard, allergy-claim guard) wrap every model output, and a 3-second one-shot `interim` timer (`interim.ts`) speaks `"One moment."` if classification ever runs slow.
  4. **Speech Rewriter & TTS (`speech-rewriter.ts`):** Every reply runs through `beforeSynthesize` (`Speech_Rewriter`) before **Deepgram Aura-1** (`@cf/deepgram/aura-1`) synthesis, while screen text stays crisp and formatted.
  5. **Measured Unit Economics:**

     $$
     \text{Cost}_{\text{turn}} = \underbrace{\$0.00064}_{\text{Flux STT (5 s)}} + \underbrace{\$0.00013}_{\text{26B LLM (no thinking)}} + \underbrace{\$0.00300}_{\text{Aura-1 TTS (200 chars)}} \approx \$0.0038/\text{turn}
     $$
- **Singleton Coordination Object (`src/server/registry.ts`):** One `Registry` Durable Object serializes all race-sensitive state: account registry (max 15 accounts), concurrent tab limits (1 store tab per user, 20 total), room hours (`room_hours`), memberships (`room_members`, atomic max-5 admission), private room allowlists (`private_room_allowed`), server-reconciled Block party transcripts (`room_log`), and reusable RealtimeKit meeting IDs (`area_meetings` and `user_meetings`). Room expiration is computed on read from wall-clock time—requiring **zero background alarms** on `Registry`.
- **Shared Catalog & Public Datasets (`migrations/0001–0006`, `scripts/cnf/`, `scripts/geo/`):**
    - **Cloudflare D1** stores the 30 products, 12 coupons, Health Canada priority allergens, and per-100 g nutrition generated from **Health Canada's Canadian Nutrient File 2015** (`Open Government Licence - Canada`) via `scripts/cnf/build-nutrition-sql.py`.
    - `scripts/geo/build-area-table.py` precomputes centroids for **520 Ontario FSAs** (shoelace polygon centroid from **Statistics Canada 2021 Census FSA Cartographic Boundary File**, `Open Government Licence - Canada`) and **1,802 California ZCTAs** (**US Census Bureau 2024 ZCTA Gazetteer**, US Public Domain) into a build-time generated table (`src/shared/area-table.ts`, protected from hand edits by `write-guard.sh`, **\$0 runtime geocoding cost**, server-only import).
    - Pure Haversine distance (`src/shared/geo.ts`, $R = 6371\text{ km}$) powers both the 10 km public-room overlap guard and the N/S/E/W markers of the pure-SVG `RadiusMap`:

      $$
      d(a,b) = 2R \arcsin\!\left(\sqrt{\sin^2\!\left(\frac{\phi_2 - \phi_1}{2}\right) + \cos\phi_1 \cos\phi_2 \sin^2\!\left(\frac{\lambda_2 - \lambda_1}{2}\right)}\right)
      $$
- **Neighborhood Voice Chat (`src/server/realtime.ts`, `src/client/room/`):** **Cloudflare RealtimeKit** (`@cloudflare/realtimekit` Core SDK + only the official `rtk-participants-audio` component from `@cloudflare/realtimekit-ui`) running an audio-only preset (`AUDIO_ROOM`, zero video/screenshare) with Deepgram Nova-3 live transcription, server-side join token minting, queued mic transitions (`mic-queue.ts`), a 2-second post-**J**-release WebRTC disconnect paired with a `keepalive` server-side participant kick (`/api/room/leave`), and one-shot server-side idle and end-of-hour participant kicks.
- **Zero-Trademark Visual Assets (`public/products/`, `public/setup/`):** All 30 studio product images (`public/products/manifest.json`) were generated with **FLUX.1 schnell** on Workers AI (Apache-2.0, ~\$0.0011/image, visually audited and regenerated whenever stray text or stickers appeared), paired with 8 custom SVG setup troubleshooting drawings (`public/setup/*.svg`)—using exclusively fictional house brands (*Sunny Farm*, *Lakeview*, *Maple Ridge*, *Green Valley*).

### Verification & FinOps Safety

Everything runs through a single verification pipeline (`pnpm run verify`): TypeScript strict checking across 4 tsconfigs, `oxlint --deny-warnings` (including all 36 `jsx-a11y` rules across 115 files), my two custom Kiro Power static scripts (`cost-guard` and `vm-voice-a11y`), **20 unit test files (93 tests)**, and **11 real Cloudflare Workers runtime test files (37 tests)** via `@cloudflare/vitest-plugin` (`remoteBindings: false`), plus live end-to-end suites (`scripts/e2e/store-ui.mjs`, `checkout.mjs`, `room-limits.mjs`, `room-shutdown.mjs`, `private-room.mjs`, `a11y-scan.mjs`, `eval.mjs`, `idle-connection.mjs`). The 63 hook tests run separately (`bash .kiro/hooks/scripts/test-hooks.sh`), and the `hackathon-rules` power runs before submission.

---

## Challenges I ran into

Stitching voice AI, real-time WebRTC, stateful edge billing, and OS screen readers together exposed hard, non-obvious failures that only showed up under real-world testing and telemetry:

1. **Silent 5-Second Speech-to-Text Disconnects & Cut-Off Senior Pauses:** My initial push-to-talk implementation used the Voice SDK's `mute()`. Live testing and Workers Observability logs proved that muting stops sending audio frames, causing Deepgram Flux to drop its WebSocket **exactly 5.0 seconds** after release—cutting off replies mid-sentence. Even after fixing that, Flux's automatic turn detection split a senior's natural thinking pause (`"I'd like... [5 s] two tomatoes... [10 s] please"`) into 3 broken turns.

   - *Fix:* Built a custom `PushToTalkInput` (`AudioWorklet`) that streams 16 kHz PCM mic audio while **F** is held and zero-filled silence frames otherwise, paired with a server-side `Request_Collector` that joins sentences until **F** is released (proven with an automated 17.5 s synthetic-speech test with 5 s and 10 s pauses).
1. **A Hidden 15-Minute Durable Object "Ghost Billing" Bug:** During a 65-minute idle WebSocket hibernation test, one idle client stayed awake only 3.6 s total (0.46 GB-s), proving hibernation worked—yet a *second* `ShopperAgent` stayed awake **60 seconds every minute for 15 straight minutes** with 0 ms CPU! Digging into Workers Logs revealed a cancelled WebSocket upgrade triggered a platform default (compatibility date `2026-10-01`) where pending I/O prevented Durable Object eviction for 15 minutes.

   - *Fix:* Reproduced it intentionally with a cancelled-upgrade script, added `durable_object_io_tasks_do_not_prevent_eviction` to `wrangler.jsonc`, and re-verified that the object went back to sleep in 1.4 s.
1. **A Server-Side Voice Kick API That Returned `200 OK` While Kicking Nobody:** Testing the hard room time cap with browser timers intentionally disabled (`room-shutdown.mjs nocaps`) revealed that calling RealtimeKit's kick endpoint with `custom_participant_ids` returned HTTP `200` with `participants: []`—leaving the user connected and billing per minute!

   - *Fix:* Probed the API directly, switched to kicking by the saved meeting `participant_ids`, and re-verified automatic server removal to the exact second.
1. **36x Hidden Cost in Muted Live Transcription:** Querying Workers AI analytics (`aiInferenceAdaptiveGroups`) after multi-laptop Block party tests revealed that `@cf/deepgram/nova-3-ws` bills **~2.0× connected participant minutes** even while muted (~\$0.0184/participant-minute—36× the \$0.0005 voice transport fee).

   - *Fix:* Enforced multi-layer shutdown caps: the browser disconnects from RealtimeKit **2 seconds after releasing `J`** (`ROOM_AFTER_RELEASE_MS`) and fires a `keepalive` `POST /api/room/leave` that immediately kicks the participant on the server (even across tab closes), backed by a 10-minute hold/idle cap, a 31-minute server idle kick, a 1-hour room-end server kick alarm, and max 5 seats per room.
1. **7-Second Latency From Invisible "Thinking" Tokens:** Even accurate Workers AI models took ~7.2 s per turn. Profiling proved catalog search took just **0.02–0.16 ms**—the real culprit was hidden reasoning (`enable_thinking`) enabled by default, burning ~95 invisible output tokens just to say `"hello"`.

   - *Fix:* Disabled hidden reasoning (`reasoningEffort: null`) and added pre-search in code, slashing latency from **7.2 s down to 2.5 s** from a laptop (**1.8 s median** inside Cloudflare) while achieving **60/60** eval accuracy.
1. **Passing `axe-core` With 0 Violations Yet Still Failing Blind Users:** Automated `axe-core` scans reported **0 violations across every screen**, yet real keyboard and macOS VoiceOver testing surfaced major usability gaps:

   - Moving `.focus()` immediately after a live-region update cancelled VoiceOver's error speech;
   - Browser `speechSynthesis` talked over macOS VoiceOver on the Dashboard;
   - Native `<select>` dropdowns behaved poorly inside CSS `transform: scale(...)` containers and obscured available postal/ZIP codes on `Tab`;
   - CoreAudio on macOS muted our `"block party disabled"` voice cue when RealtimeKit tore down the WebRTC mic track at the exact instant of release.
   - *Fix:* Paired labeled `<select>` dropdowns inside a dedicated always-visible scroll container, routed Dashboard feedback strictly through `StatusAnnouncer` (latest-wins, zero duplicate TTS), attached full card/error summaries via `aria-describedby` + `aria-invalid`, and introduced a 2-second grace window + 250 ms post-`meeting.leave()` settle timer so CoreAudio releases cleanly before speaking `"block party disabled"`.
1. **Concurrent Allergy Sync Race & Model Hallucination Guards:** Updating allergies on the Dashboard didn't immediately reflect in an open Store session due to three simultaneous bugs traced by Kiro's `context-gatherer` subagent (old conversation lines overriding saved allergies, an in-flight turn overwriting a fresher Dashboard save, and the LLM verbally claiming `"I've added cheddar"` or `"I've noted your allergy"` without invoking tools).

   - *Fix:* Read saved allergies fresh at turn start, wipe stale history on allergy changes, reject stale turn writes, and enforce deterministic code guards + unit/live-eval tests for cart and allergy claims.
1. **Local Dev Secret Leakage Discovered by a Worker Test:** Early local test output showed Wrangler loading *every* key from `.env.local`—including my account API token—into the Worker's `env`.

   - *Fix:* Locked down `wrangler.jsonc` with `secrets.required` and added a regression test in `test/worker/health.test.ts` that fails immediately if any unauthorized credential reaches Worker `env`.

---

## Accomplishments I'm proud of

- **Zero Unconfirmed Cart Mutations Across 700+ Automated LLM Eval Turns:** By separating proposal tools from deterministic confirmation in `Cart_Reducer` (`ADR002`), cart safety is an architectural invariant—not a prompt prayer.
- **14/14 Live Voice-Socket Eval Cases & 0 `axe-core` Violations Across Both Themes:** The live store assistant eval (`scripts/e2e/eval.mjs`, 14 behavior cases including allergies and voice checkout, each over the real socket) passed 14/14. Every screen (Login, Setup, Dashboard, Store, Checkout) passes `axe-core` WCAG 2.2 AA in both Dark and Light mode, with **98/98 contrast pairs** verified by my custom `vm-voice-a11y` power and **0 errors / 0 warnings** across 115 files in `oxlint --deny-warnings`.
- **Proving Property-Based Tests Beat Example Tests With a Real Mutation Study:** Across **31 `fast-check` properties** in 17 test files (running in both Node and the real Cloudflare Workers runtime), I seeded 7 realistic bugs one by one—hand-written unit tests caught **0/7**, while my properties caught **7/7** and shrank each failure to a tiny counterexample (and even exposed a subtle weakness in my own allergy property, which I then strengthened!).
- **Battle-Tested FinOps Safety Measured in Production Telemetry:** Verified end-to-end with 65-minute idle hibernation runs (0.46 GB-s total), cancelled-upgrade eviction fixes, and live `nocaps` server-kick proofs—ensuring Virtual Mart uses <0.02% of monthly included Durable Object compute during full test days and never leaks zombie sessions.
- **Real Two-Laptop Voice & Screen-Reader Experience:** Validated live across macOS (VoiceOver) and Windows (NVDA/keyboard) with real microphones, two simultaneous shoppers in a shared neighborhood room, live Block party transcription, and penny-exact hourly delivery fee splitting.
- **Zero-Cost, Fully Licensed Open Data Integration:** Cleanly integrated Health Canada CNF 2015, Statistics Canada 2021 Census FSAs, and US Census 2024 ZCTAs with verified official licenses, automated build scripts, in-app attributions, and zero runtime geocoding spend.

---

## What I learned

- **Automated accessibility audits are necessary, never sufficient:** A screen can score 100/100 on automated accessibility audits and 0 `axe-core` violations while still losing keyboard focus, trapping VoiceOver on a scaled `<select>`, or drowning out OS speech with competing TTS. Pairing static checks (`vm-voice-a11y`, `oxlint`) with exploratory MCP keyboard walks (`a11y-reviewer`) and real macOS VoiceOver / Windows NVDA testing was transformative.
- **Measure on the real runtime—never guess from localhost:** Local dev hid 5-second STT idle drops, 15-minute cancelled-upgrade DO billing, 2× muted transcription billing, and localhost LLM timeouts that ran in 1.8 s on the edge. Observing real platform telemetry turned vague hunches into surgical fixes.
- **A passing test proves nothing until you watch it fail on a bug:** Mutation-checking my own `fast-check` properties caught a blind spot in my allergy warning test (single-allergen seed data masked multi-allergen bugs on real products like Honey Almond Granola).
- **Guardrails belong in deterministic tooling, not just prompts:** Moving safety rules out of prose and into `Cart_Reducer`, shell-only Kiro hooks (63 tests), and custom Kiro Powers (`cost-guard`, `vm-voice-a11y`, `hackathon-rules`) meant both the application and the development workflow stayed safe even across long multi-week sessions.
- **Voice economics invert intuition:** In a voice AI pipeline, the LLM costs ~\$0.00013/turn (~3% of total cost), while TTS accounts for ~80%—and continuous live room transcription costs 36× more than WebRTC audio transport. Measuring actual per-component cost early saved days of premature LLM optimization and prevented real billing surprises.

---

## What's next for Virtual Mart

1. **Optional 3D Storefront Mode for Sighted Shoppers:** Adding an opt-in React Three Fiber (v9) walkable 3D aisle experience built from CC0/custom GLB models on top of the exact same `ShopperAgent`, cart, coupons, and Block party engine—while keeping the 2D store complete and first-class for blind and low-vision shoppers (`PRD01 D70`).
2. **Family Viewer & Caregiver Rooms:** Allowing seniors to invite adult children or caregivers in other cities into read-only family order visibility or personal family shopping rooms (`PRD01 D91`) so families can assist remotely without taking away the senior's autonomy.
3. **Real Store-Partner Catalogs & Dynamic Delivery Routing:** Expanding beyond Toronto and San Francisco across all Ontario FSAs (520 already precomputed) and California ZCTAs (1,802 already precomputed), integrating real local grocer inventory feeds, real delivery-distance batching, and retailer-sponsored fee waivers when neighborhood room volume crosses batch thresholds.
4. **Store Accessibility Widget & B2B Pilot (Startup Path):** Packaging Virtual Mart's dual-channel voice + screen-reader shopping engine and neighborhood fee-splitting layer as a turnkey accessible storefront for regional grocers looking to turn AODA/ADA compliance into a loyal, lower-last-mile-cost senior customer channel.
5. **Multilingual Voice Support & Speech-to-Speech Benchmarking:** Evaluating next-generation speech-to-speech models against my existing 14-case live accuracy/safety eval (accuracy first, cost second) and expanding spoken languages for multicultural senior communities across Ontario and California.

---

# Project Media

Below is the prioritized screenshot shot list to capture from **https://virtual-mart.phenomleads.com** (at 1920×1080 or crisp 16:9 desktop viewport) for the Devpost gallery:

1. **`01-store-hero-dark.png` — Store Page (Dark Mode, Primary Hero Shot)**

   - *State:* Signed in, inside an active Toronto public room (e.g., *Downtown Core (M5V)* showing minutes remaining in the top bar), Store Assistant tab open showing a completed voice conversation with a numbered choice or allergy-warned confirmation, Products column showing 6 product cards with coupons and a visible **Warning: contains ...** orange allergy banner on the top matching item, Cart column populated with 2–3 items showing coupon savings and subtotal.
   - *Why:* Immediately communicates the entire product experience (Design + Potential Impact) in one glance.
1. **`02-store-light-mode.png` — Store Page (Light Mode, High-Contrast AAA View)**

   - *State:* Same Store screen toggled to **Light mode** (`Dark mode` button visible in top bar) with a live recording `#mic-level` meter or Coupons view active (`Coupons (12)`).
   - *Why:* Proves intentional low-vision accessibility and visual polish across both themes (98 checked contrast pairs).
1. **`03-dashboard-rooms-and-map.png` — Dashboard: Delivery Address + Closest Hub, Public & Private Rooms + 10 km SVG Map**

   - *State:* `/dashboard` showing **Step 1: Choose region** (`Toronto (Ontario)` / `San Francisco (California)`), the unified **Delivery Address & Closest Hub** bar (or pre-filled Step 2/Step 3 form), an open public room card + an open invite-only private room card displaying the self-drawn **10 km SVG `RadiusMap`**, **Your orders** (with saved delivery address), **Your food allergies** checkboxes, and the open-data footer credits (Statistics Canada, US Census Bureau, Health Canada OGL-Canada).
   - *Why:* Highlights closest-hub matching, neighborhood delivery consolidation, the pure-SVG map, open datasets, and full keyboard/VoiceOver UX.
1. **`04-block-party-multi-shopper.png` — Block party Tab & Shared Delivery Fee Split**

   - *State:* Two shoppers inside the same room (e.g., side-by-side or Store **Block party** tab open) showing connected neighbors, live transcribed Block party conversation lines, checked-out member orders, and the live **\$5.00 share (2 orders)** split on Checkout or Dashboard.
   - *Why:* Demonstrates the social + economic heart of the Frankenstein architecture (live WebRTC voice + transcription + penny-exact fee splitting).
1. **`05-setup-mic-check-and-troubleshooting.png` — Accessible Microphone Setup & Custom Failure Drawing**

   - *State:* `/setup` showing either (a) Step 2 recording/playback controls + `#mic-select` Microphone dropdown, or (b) a composite showing one of the 8 custom zero-trademark troubleshooting SVG illustrations (`public/setup/*.svg`) with numbered fix steps and the expandable **Technical details** disclosure.
   - *Why:* Shows thoughtful senior-friendly onboarding where users are never left stranded on silent hardware/permission errors.
1. **`06-checkout-shared-delivery.png` — Checkout Screen (With Talk Panel Still Live)**

   - *State:* Checkout screen inside the Store (Talk panel still accessible on the left, items with allergen reminders, delivery radio choices comparing *"Share delivery with your neighbors"* vs *"Deliver to me alone: \$10.00"*, fictional payment options, and order total with Tax).
   - *Why:* Shows end-to-end product completeness and transparent cost/allergy review before placing an order.
1. **`07-kiro-workflow-and-evidence.png` — Kiro IDE Engineering Setup (Architecture / Kiro Proof Shot)**

   - *State:* Clean screenshot inside **Kiro IDE** showing `.kiro/` explorer expanded (`specs/`, `steering/`, `powers/`, `agents/`, `hooks/`, `evidence/`) alongside a passing `pnpm run verify` terminal run (`oxlint` 0 errors, `cost-guard` 0 errors, `vm-voice-a11y` 98 contrast pairs 0 errors, 31 `fast-check` properties passing, 63 hook tests passing).
   - *Why:* Gives judges immediate visual proof of deep Kiro IDE usage for Technological Implementation (20%).

---

# Testing instructions or credentials the judges need to test your project, if any.

- **Live URL:** https://virtual-mart.phenomleads.com
- **Supported Environment:** **Desktop Chrome** on **macOS** or **Windows** with a working microphone and speakers/headphones. *(For screen-reader testing: **VoiceOver** on macOS via `Cmd+F5`, or **NVDA** on Windows.)*
- **Judge Login Credentials & Regional Scope:**
    - **Site Password:** `[PASTE SITE_PASSWORD FROM .env.local INTO DEVPOST'S PRIVATE TESTING FIELD — KEPT OUT OF GIT BECAUSE THIS REPO IS PUBLIC]` *(Configured live in Cloudflare Secrets Store as `VM_SITE_PASSWORD`.)*
    - **Username:** Pick any unique username of **7 to 32 English letters or numbers** (no spaces or symbols, e.g., `judge001` or `alexjudge1`). Each username gets its own isolated Durable Object (`ShopperAgent`), private delivery address, cart, allergy profile, conversation history, and order history. *(Up to 15 usernames are active at once; rate limits are generous: 300 assistant turns/hour and 60 room joins/hour per user.)*
    - **Supported Delivery Regions (Pre-Filled for 1-Click Testing):** Virtual Mart is available in **Toronto (Ontario)** and **San Francisco (California)**. Real sample addresses and postal/ZIP codes (`123 Queen St W, Apt 4B` / `M5H 2M9` for Toronto; `450 Hayes St, Apt 2A` / `94102` for San Francisco) are **already pre-filled** on the Dashboard so judges can save in a single click, or press Backspace to enter any example street address plus a **3- or 6-character Toronto postal code** (e.g., `M5V`, `M4S 1C3`) or **5-digit San Francisco ZIP code** (e.g., `94110`).

### Guided Walkthrough for Judges (~5–8 minutes)

1. **Sign In & Theme Persistence (`/login`)**

   - Open https://virtual-mart.phenomleads.com. Notice Dark Mode is the default and the browser console logs **0 errors** before sign-in.
   - Toggle **Light mode** / **Dark mode** in the header — it switches instantaneously without reloading and persists across every page.
   - Enter the site password and a new 7+ character alphanumeric username (e.g., `judge001`).
1. **Pre-Join Microphone Setup (`/setup`)**

   - New users are routed to the 2-step accessible microphone check (returning users with granted mic permission skip straight to the Dashboard, with a manual **Test microphone** link always available).
   - Allow microphone access, optionally choose a headset in the **Microphone** dropdown, click **Start recording**, say *"Hello Virtual Mart"*, click **Stop recording**, click **Play my recording**, and then activate **I heard my voice: go to dashboard** (unlocks only after playback completes, proving both mic and speakers work).
1. **Dashboard: Region, Delivery Address + Closest Hub, Public/Private Rooms & Keyboard UX (`/dashboard`)**

   - **Keyboard / Screen-Reader Test:** Press `Tab` / `Shift+Tab` from the top — verify the *"Skip to neighborhood rooms"* link appears on focus, and every control announces full context with zero overlapping voices.
   - **Step 1 (Region):** Switch between **Toronto (Ontario)** and **San Francisco (California)** using `ArrowLeft`/`ArrowRight` (or click). Notice the sample street address and postal/ZIP code update automatically for that city.
   - **Step 2 & Step 3 (Mandatory Delivery Address & Closest Hub):** Review the pre-filled sample address (or hit Backspace to type any Toronto 3- or 6-character postal code like `M4E` / `M4S 1C3`, or San Francisco 5-digit ZIP like `94110`, and click **Find closest**). Step 3 automatically sorts and pre-selects the closest supported neighborhood hub (`Downtown Toronto (M5V)` or `SoMa (94103)`). Click **Save delivery address** — the card collapses into a compact summary bar and unlocks both **New order: go to the store** and the **Public rooms | Private rooms** tabs.
   - **Public Rooms Tab & Private Rooms Tab:**
       - On the **Public rooms** tab, all hubs for your city rearrange closest-first with your saved hub pinned as **Card #1** — click **Enter** right on Card #1 to start/join that 1-hour room in one click (and inspect the self-drawn **10 km SVG `RadiusMap`**).
       - Switch to the **Private rooms** tab (shows only private rooms you created or were invited to) and click **`+ Create private room`** on the `+` card to open a custom-named invite-only room (up to 4 usernames, max 1 active private room per person).
   - **Allergies:** Check **milk** (or **peanuts**) under **Your food allergies** and click **Save allergies**.
   - Click **New order: go to the store**.
1. **Store Assistant — Push-to-Talk `F` (or Gold Microphone Button)**

   - **Hold `F`** (for at least 250 ms; you will hear *"store assistant enabled"* before recording starts, and see the live `#mic-level` meter):
       - Say: **"Do you have tomatoes?"** and release `F`. The assistant replies *"Let me check."*, shows matching tomato cards, and speaks natural prices (*"3 dollars and 49 cents per pound"*).
       - Test **Bare "yes"**: Hold `F` and say just **"Yes"** — deterministic code (`none (code)`) replies with numbered Option 1 / Option 2 without changing your cart.
       - Test **Human-in-the-Loop Confirmation**: Hold `F`, say **"Option one"**, then say **"Yes"** to confirm (or **"No"** to cancel). Notice the cart never changes until you explicitly confirm.
       - Test **Allergy Safety**: Hold `F` and ask for **"Old cheddar cheese"** (if you saved `milk` as an allergy). Notice the card displays an orange warning banner first, and the assistant warns you about milk *before* asking *"Say yes or no."*
       - Test **Senior Thinking Pauses**: Hold `F`, say *"I'd like..."*, pause 5 seconds while still holding `F`, say *"...one baby spinach please"*, then release `F`. Everything merges into a single request.
       - Test **CNF Nutrition & Coupons**: Ask **"How much protein is in wild sockeye salmon?"** or **"What coupons do you have?"** (12 active coupons across 30 products).
       - Test **Voice Theme Switch**: Hold `F` and say **"Switch to light mode"** (handled in code with 0 LLM calls).
   - You can also browse via the **Search products** box, numbered pages (`1`–`5`), **Coupons (12)** button, and Cart `+`/`-`/`Remove` controls (all operable via keyboard).
1. **Block party Voice Room & Shared Delivery Split — Push-to-Talk `J` (Two Devices or Two Incognito Windows)**

   - Sign in as a **second username** (e.g., `judge002`) in a separate device or private window, and enter the **same room** on `/dashboard`.
   - Open the Store on both sessions, select the **Block party** tab (or press and hold **J** / toggle the blue microphone button on both).
   - Speak while both hold **J**: audio transmits cleanly between neighbors, live transcripts appear in the shared **Block party** log, and releasing **J** immediately mutes your mic and silences incoming audio (*"block party disabled"*).
   - Place an order on Checkout in both sessions using **"Share the delivery with your neighbors"**: checkout shows the delivery as "up to \$10.00 (tentative)"; under **Your orders** on both Dashboards the tentative share drops from **\$10.00** to **\$5.00 each** once both orders are placed, and becomes final when the room's hour ends, and see each checked-out neighbor's items in the Block party tab.
1. **Optional Screen-Reader Check (macOS VoiceOver / Windows NVDA)**

   - Turn on VoiceOver (`Cmd+F5`) or NVDA. Navigate `/dashboard` and `/` with `Tab`, `Shift+Tab`, and Arrow keys. Verify that while holding `F` or `J` (or while the store assistant speaks), the screen reader stays quiet, and after each reply or cart button press, exactly one concise status line is announced.

---

# Explain how your project meets the main technology requirement.

Virtual Mart was architected, specified, audited, tested, and hardened from day one inside **Kiro IDE**. Rather than using AI only for ad-hoc code generation, I treated Kiro IDE as a disciplined engineering system—combining **Specs**, **Steering**, **Custom Powers**, **Custom Agents**, **Agent Hooks**, **MCP**, **Property-Based Testing (`fast-check`)**, and **Repo Memory** so every domain rule (accessibility, voice safety, and edge cost control) had a single source of truth and automated enforcement. Every artifact referenced below lives inside `/.kiro/` at the root of this repository, backed by an itemized engineering log in `.kiro/evidence/README.md` and `.kiro/evidence/kiro-features.md`.

---

### 1. Spec-Driven Development (and Comparison With Vibe Coding)

I structured Virtual Mart across three full Kiro IDE specs—each requirements-first in **EARS notation** (`WHEN ... THE <System> SHALL ...`), followed by an architecture/data-model/correctness-property design document, a dependency-ordered task plan, and a human E2E checklist:

- **Phase 1 Core Engine** (`.kiro/specs/phase1-core-engine/`): 17 EARS requirements, **34 open questions** (each expanded with a real-world example, trade-offs, and recommendation before writing code), a complete browser+server **Caps Table**, 9 formal correctness properties, and 12 task groups traced back to requirement IDs.
- **Phase 2 Gamified 2D Store + Addendum A** (`.kiro/specs/phase2-gamified-2d-store/`): Unified 2D 16:9 store, coupons, checkout, and group delivery. When the room architecture evolved into hourly neighborhood rooms + Dashboard, I used **Addendum A** (items 1–29, tasks `10.1–10.9`) directly inside the Phase 2 spec so one document stayed the authoritative source of truth alongside the original requirements.
- **Phase 3 Add-Ons** (`.kiro/specs/phase3-addons/`): 25 EARS requirements covering 11 add-ons (built-in Ontario/California geocoding, private rooms + SVG map, light/dark mode on all pages, 30-product catalog + 12 priority allergens, mic selector, permission listener, `"One moment."` interim filler, bare `"yes"` handling, live level meter, 8 custom setup SVGs, focus/clean-login polish), 6 additional correctness properties, and a **29-wave (waves 0-28) parallel Task Dependency Graph** (`tasks.md`).

**Using Kiro's Analyze Requirements:** Before coding Phase 1, I ran Kiro's cross-requirement **Analyze Requirements** check. It discovered **9 cross-requirement edge-case gaps** that were invisible inside individual requirements—including atomic 30-day restore of cart/allergies/history, display-before-audio ordering, concurrent room joins racing for the last seat, server-vs-browser cap races, and an allergy change arriving mid-turn. Seven immediately became new EARS acceptance criteria (`1.8`, `7.12`, `9.4`, `10.13`, `14.7`, `16.8`, `17.6`) and later became concrete integration tests (such as 8 shoppers racing for 5 seats simultaneously in `test/worker/room.test.ts`).

**Spec-Driven Development vs. Vibe Coding (Measured Difference):**
I intentionally ran three exploratory hardware/API spikes in `.spikes/` (local only, gitignored because it holds test credentials) using rapid vibe coding *before* locking the specs; the results are recorded in `.kiro/evidence/spikes/spike01–03`. The contrast was stark:

- **Vibe-coded `spike02b`** needed **4 separate broken attempts** to get microphone recording working end-to-end, chasing wrong hypotheses each time (first missing permissions, then silent `VoiceClient.startCall()` failure before WebSocket connect, then blaming a 7-minute idle timeout before logs proved Flux actually drops 5.0 s after mute stops audio frames).
- **Spec-driven Phase 1–3 tasks** converted every validated spike finding and ADR (`ADR001`, `ADR002`) into explicit EARS criteria, a Caps Table, and required property tests *before* coding. Instead of discovering architecture breaks through trial and error, changes referenced exact requirement lines, each task deployed cleanly against automated live checks, and rework dropped dramatically.

---

### 2. Steering Docs & Single-Source-of-Truth Strategy

Early on, a single monolithic steering file (`project.md`, later retired and replaced) grew noisy and loaded server cost rules during CSS edits and UI rules during backend work. I refactored `.kiro/steering/` into **7 focused steering files across all three inclusion modes**:

| Steering File                     | Mode                                                                      | Scope & Purpose                                                                                      |
| --------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `.kiro/steering/product.md`       | `always`                                                                  | Product name ("Virtual Mart"), F/J channels, American English, `accuracy > cost > latency`, vendor-neutral Kiro artifact naming |
| `.kiro/steering/tech.md`          | `always`                                                                  | Pinned stack versions, dual Vitest projects (`unit` + `worker`), `pnpm run verify`, `.env` vs `.dev.vars` rule, license checks |
| `.kiro/steering/structure.md`     | `always`                                                                  | Single-owner architecture (`StatusAnnouncer.tsx`, `push-to-talk.ts`, `speech.ts`, `timers.ts`), protected generated files |
| `.kiro/steering/accessibility.md` | `fileMatch` (`src/client/**/*.tsx`, `*.css`, `push-to-talk*`, `speech*`)  | Quiet-during-hold rules, token colors, plain senior-friendly copy                                    |
| `.kiro/steering/cost-rules.md`    | `fileMatch` (`src/server/**/*.ts`, `push-to-talk*`, `room*`, `timers.ts`) | Durable Object bill-shock rules (`D37`), `// cost-cap:` annotations, Caps Table                      |
| `.kiro/steering/voice.md`         | `fileMatch` (`shopper-agent*`, `assistant/**`, `conversation*`, `speech*`, `cart*`) | Voice pipeline, `Speech_Rewriter`, library gotchas that previously bit us                            |
| `.kiro/steering/rules-check.md`   | `manual` (`/rules-check`)                                                 | Includes full official competition rules and the `hackathon-rules` power's rule ids for on-demand compliance checks |

**The strategy that made the biggest difference:** Rather than duplicating rules across steering docs, agents, and linters, `accessibility.md`, `cost-rules.md`, and `voice.md` pull rules directly from my custom Kiro Power `SKILL.md` files and `ADR002` using Kiro's **`#[[file:...]]`** inclusion syntax (e.g., `#[[file:.kiro/powers/vm-voice-a11y/skills/voice-a11y-review/SKILL.md]]`). Every rule has **one canonical definition, severity, and fix message**—shared automatically across Kiro steering, custom agents, `pnpm run verify`, and pre-deploy hooks—while `fileMatch` keeps context lean so rules load only when editing matching files.

---

### 3. Custom Kiro Powers (Built In-House, Zero Third-Party Powers)

Instead of installing generic third-party powers, I built **three domain-specific Kiro Powers** in `.kiro/powers/` (the source, versioned with the code) and imported each into Kiro IDE through **Add Custom Power → Import power from a folder**, using the official **Agent Plugins** format (`plugin.json` + `skills/*/SKILL.md` + `references/report-schema.json` + zero-dependency Node static-analysis scripts with structured JSON output and exit codes):

1. **`cost-guard`** (`.kiro/powers/cost-guard/`):

   - **Skill `cost-check` (`COST-1` to `COST-6`):** Statically enforces zero `setInterval` (`COST-1`), zero recurring or self-rescheduling alarms (`COST-2`), raw `setTimeout` restricted exclusively to `timers.ts` (`COST-3`), mandatory `// cost-cap: <reason>` annotations on every `keepAlive`/`setAlarm`/`schedule`/`waitUntil` (`COST-4`), zero unbounded loops (`COST-5`), and hibernating WebSockets only (`COST-6`).
   - **Skill `post-deploy-check`:** Defines exact thresholds and procedures for measuring post-deploy Durable Object `activeTime` and `duration` (GB-s) against baselines.
   - **Measured Impact:** Tested against bad/good fixtures (**11/11** seeded violations caught, 0 false positives). When run against my earlier spike code before promotion, it caught **16 real cost violations**, including an uncapped `setInterval` in `keepalive.ts`. Today it audits 63 files in `pnpm run verify` with 0 errors and 0 warnings.
1. **`vm-voice-a11y`** (`.kiro/powers/vm-voice-a11y/`):

   - **Skill `voice-a11y-review` (`VA-1` to `VA-6` scripted + `VA-R1` to `VA-R6` human/agent review):** Structurally guarantees that `aria-live`/`role="status"|"alert"|"log"` appear *only* in `StatusAnnouncer.tsx` (`VA-1`), global key listeners appear *only* in `push-to-talk.ts` (`VA-2`), browser TTS appears *only* in `speech.ts` (`VA-3`), zero positive `tabIndex` (`VA-4`), visible `:focus-visible` styles whenever outlines are overridden (`VA-5`), and color literals restricted to `tokens.css` with automated WCAG 2.1 contrast calculation on every declared `contrast:` comment (`VA-6`, failing below 4.5:1 AA / 3:1 UI and warning below 7:1 AAA on `body` pairs).
   - **Measured Impact:** Caught **9/9** fixture violations (0 false positives), **12 violations** on earlier spike code, prevented a duplicate live region from entering the Dashboard, and continuously verifies **98 contrast pairs** across Dark and Light mode on every screen.
1. **`hackathon-rules`** (`.kiro/powers/hackathon-rules/`):

   - **Skill `rules-review` (`RULES-1` to `RULES-5` scripted + `RULES-R1` to `RULES-R7` agent review):** Checks the submission against `scratchpad/hard-rules.md` by quoting it, never paraphrasing it. The script finds each rule's line by an anchor phrase from the rules file, so every finding carries the exact rule line and words; if an anchor disappears it stops with exit code 2 instead of guessing. Scripted: an open source `LICENSE` at the root (`RULES-1`), `.kiro/` present and not ignored by git (`RULES-2`), specs, hooks and steering present (`RULES-3`), a README (`RULES-4`), and a write-up section for each Kiro question in rule lines 111-118 (`RULES-5`). Review-only rules cover the video, trademarks, bonus prizes, pre-existing work, third-party data and each write-up claim.
   - **Measured Impact:** On a deliberately broken test repo (no open source licence, `.kiro/hooks` in `.gitignore`, a thin write-up) it reported 2 errors and 7 warnings, each with the correct rule line; on this repo, 0 errors and 0 warnings.
   - **Dogfooding:** I built this power after running the `rules-auditor` agent on the submission itself and seeing which checks repeated every time. The agent now runs the script first, then the review-only rules. Its final pre-submission run on this write-up caught stale numbers (fast-check property count, Setup picture count, eval case count) and a `voice.md` steering pattern that pointed at the wrong folder (now fixed).

All three powers follow the same pattern: each rule has an id, a severity and one canonical fix text, shared by the script, its custom agent, the steering file that includes it, and (for cost and accessibility) `pnpm run verify` and the deploy gate. Each power was tested on seeded bad files, clean files and the real repo before I relied on it.

---

### 4. Custom Agents & Built-In Subagents

I created **three least-privilege, read-only Custom Agents** in `.kiro/agents/` inside Kiro IDE—each explicitly denied general file writes (`fs_write: deny`), scoped to allow-listed shell commands and dedicated MCP servers, and bound directly to its Power skill via `skill://`:

| Custom Agent                                          | Permissions & Tools                                                                                  | Concrete Issues Found That Scripts/Tests Missed                                                      |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **`cost-auditor`** (`.kiro/agents/cost-auditor.md`)   | Read-only (`fs_write: deny`), `cost-guard` script + read-only git, `@observability` MCP              | **Caught 5 subtle runtime cost leaks** that passed static `cost-check` because the `// cost-cap:` comment existed, but the exit path didn't clear it: (1) 150 s call timer orphaned when a socket closed mid-call; (2) Block party join finishing *after* tab hide stayed connected and billing; (3) Dashboard timers ran while hidden and re-armed indefinitely; (4) room reload after pause restarted timers; (5) Setup mic re-check had no max retries. Also verified post-deploy DO awake time (**37 s** total during tests, **0 s** after). |
| **`a11y-reviewer`** (`.kiro/agents/a11y-reviewer.md`) | Read-only (writes limited to `.spike-out/`), `vm-voice-a11y` script + `oxlint`, `@devtools` & `@browser` MCPs | **Caught 13 real keyboard & screen-reader bugs** that `oxlint`, `vm-voice-a11y`, *and* `axe-core` (0 violations!) all missed: focus dropping to `<body>` after *"Back to the store"*, *"Coupons"*, *"Next"* on the last page, and removing a cart item; missing arrow-key navigation between cart lines; unreachable Talk panel by keyboard; unannounced pagination; raw arrow symbols read aloud; stale `"Step 2"` page title; and login console `401`. Fixed and re-verified live. |
| **`rules-auditor`** (`.kiro/agents/rules-auditor.md`) | Read-only (`fs_write: deny`), `hackathon-rules` script + read-only git, `scratchpad/hard-rules.md`  | Audited the repo and submission strictly against quoted rule lines—first run: untracked hook files, branch layout, empty submission/video drafts and open licence items; final run on this write-up: stale counts and a mis-pointed steering pattern. Its repeated checks became the `hackathon-rules` power. |
| **Built-in `context-gatherer` subagent**              | Read-only codebase trace                                                                             | Diagnosed why Dashboard allergy edits weren't immediately honored in the Store, isolating **3 simultaneous root causes** (stale conversation history overriding saved state, an in-flight turn overwriting a newer Dashboard save, and missing code guards against unbacked model allergy claims). |

---

### 5. Agent Hooks (Zero-Credit Shell Guardrails + 63 Automated Tests)

Every hook in `.kiro/hooks/` is a **shell-only, zero-credit, deterministic guardrail**—zero LLM calls, zero retry loops, hard blocks only—engineered in response to real project incidents:

- **Lesson from an early failed hook:** On my first day, I tested a `PreToolUse` secrets hook that scanned the *entire* tool payload (including edited markdown contents). It immediately blocked normal doc edits that merely mentioned `.env.local`. I reverted it and established a core hook engineering rule: **PreToolUse guards inspect only the command string or target file path—never file content—and every hook gets an automated test suite before activation.**
- **The 6 Production Hooks (`.kiro/hooks/*.json` & `.kiro/hooks/scripts/`):**

  1. `safety-guard.json` (`PreToolUse`, `shell`): Blocks file deletions (`rm`), destructive git (`reset --hard`, `checkout --`, `push -f`), accidental `git commit`/`push` (reserved for the human), `git add -A`, staging `.spikes/`/`.env`/`mcp.json`, formatters run without explicit file paths (which once rewrote 271 files!), printing secrets, `/tmp` writes, and system Node mutations.
  2. `write-guard.json` (`PreToolUse`, write/delete tools): Path-only guard blocking deletes, writes outside the repo, `.git/`, `.env`, `.dev.vars` (which silently causes Cloudflare to ignore all `.env` files!), and hand edits to generated files (`worker-configuration.d.ts`, `routeTree.gen.ts`, `src/shared/area-table.ts`).
  3. `deploy-gate-pre.json` (`PreToolUse`, `shell`): Intercepts `wrangler deploy` and runs `cost-guard`, `vm-voice-a11y`, and `tsc`—blocking deployment with exact findings if anything fails.
  4. `deploy-gate-post.json` (`PostToolUse`, `shell`): Runs `scripts/check-live.mjs` after `wrangler deploy` to prove the live site actually serves the newly built bundle (preventing a repeat of an earlier stale-build deploy) and prompts the post-deploy `cost-auditor` check.
  5. `standing-rules.json` (**Post Compaction**, `PostCompact`): Kiro IDE compacts long chats automatically; this hook re-injects the critical standing rules right after, so they never silently drop out of context.
  6. `observability-read-only.json` (`PreToolUse`, observability MCP): Enforces read-only access (`GET` and `POST` strictly to analytics/logs query endpoints; blocks `PUT`/`PATCH`/`DELETE` or arbitrary `POST`) regardless of underlying token scope.
- *(Earlier workflow hooks—`docs-sync-check.sh` on `Stop`, `session-start.sh`, and `post-task-verify.sh`—are also preserved in `.kiro/hooks/scripts/` as part of our documented iteration history.)*
- **Automated Hook Test Suite (`.kiro/hooks/scripts/test-hooks.sh`, 63 passing test cases):** Testing the hooks *before* relying on them caught **4 real bugs in the guards themselves**: `git push -f` slipping past `--force`, `root/../other` path-traversal escaping the workspace check, a regex that accidentally blocked `git status` and `pnpm run lint`, and `git checkout -- file` bypassing destructive-git detection.
- **Checked against the hook schema:** a final review against the Kiro hook docs found every `timeout` placed inside `action`, where Kiro ignores it (so the deploy gate ran with the 60 s default instead of 180 s). All six now set `timeout` on the hook itself, confirmed by the location the IDE's own hook editor writes.

---

### 6. Model Context Protocol (MCP)

I integrated **three scoped MCP servers** inside Kiro IDE—each solving a concrete blind spot that static code reading could not cover:

1. **Browser DevTools MCP (`devtools` in `.kiro/settings/mcp.json` & `.kiro/agents/a11y-reviewer.md`):** Enabled interactive automated accessibility audits (**100/100** on Login and Setup), live accessibility-tree inspection, console error checks, and DOM measurement scripts detecting text overflow/clipping inside the scaled 16:9 Stage—uncovering cut-off cards and focus bugs across real keyboard walks.

   - *Real-World Edge Case Discovered (`PRD01 D68`):* Running the headless `devtools` server on macOS shares the desktop browser binary and temporarily silenced macOS VoiceOver—and its headless fake-mic stream recorded silence (`peak 0`). I documented the exact operational rule (toggle `devtools` off and restart the browser before manual VoiceOver runs) and paired it with a second MCP server. 
1. **Playwright MCP (`browser`, `@playwright/mcp` 0.0.84, `.kiro/mcp/playwright-mcp.config.json` & `a11y-reviewer.md`):** Configured with unsafe code-eval and file-upload tools explicitly excluded. Because its headless browser properly streams fake microphone audio, `a11y-reviewer` used it to pass microphone Setup and perform live keyboard-only walks through the Store and Checkout pages.
1. **Cloudflare Observability MCP (`observability`, `https://mcp.cloudflare.com/mcp`, scoped strictly inside `cost-auditor.md`):** Authenticated via OAuth and further restricted by the `observability-read-only` PreToolUse hook. Allowed `cost-auditor` to query live Durable Object duration (`durableObjectsPeriodicGroups`), Workers AI transcription usage (`aiInferenceAdaptiveGroups`), RealtimeKit active sessions, and Worker logs directly inside Kiro IDE after deployments.

*Clear Boundary:* MCP empowered **exploratory agent judgment** (following live focus transitions, measuring DOM overflow, auditing live production telemetry), while deterministic regression checks (`scripts/e2e/store-ui.mjs`, `checkout.mjs`, `room-limits.mjs`, `room-shutdown.mjs`, `private-room.mjs`, `a11y-scan.mjs`, `eval.mjs`) run as repeatable standalone scripts—and final audio/screen-reader quality is always verified by human ears with macOS VoiceOver and Windows NVDA.

---

### 7. Property-Based Testing (PBT with `fast-check`) & Mutation Study

Every invariant where failure would **hurt a shopper (allergies), break trust (unconfirmed cart changes or invented items), miscalculate money, leak privacy, or trigger runaway edge costs** was formalized in the spec design documents as a **required** `fast-check` property test—not optional.

In total, Virtual Mart runs **31 `fast-check` properties across 17 test files** (14 Node `unit` files + 3 real Cloudflare Workers runtime `worker` files via `@cloudflare/vitest-plugin`):

- **Human-in-the-Loop Safety & Allergies:** Cart mutates *only* on confirmed `yes` (`3,000` runs, `src/shared/conversation.test.ts`); no invented catalog IDs/prices even under adversarial scripted LLM outputs (`300` runs, `src/server/assistant/turn.property.test.ts`); every matching saved allergen warned *before* the confirmation question (`conversation.test.ts`); bare `"yes"` never mutates the cart (`conversation.test.ts`).
- **Money & Room Integrity:** Cart invariants (1–20 qty, valid IDs, whole-cent totals, `src/shared/cart.test.ts`); coupon expiry & non-negative bounds + penny-exact `shareFee` splits (`src/shared/pricing.test.ts`); order total = items + delivery share + tax (`src/shared/orders.test.ts`); stateful sequences of random `create`/`allow`/`enter`/`move`/`leave`/`checkout` operations inside the real `Registry` Durable Object verifying max 1 room per user, max 5 seats, strict private allowlists, non-disruptive invites, checked-out lockouts, and exact \$10.00 fee splits (`test/worker/rooms.property.test.ts`, `test/worker/room.test.ts`, `src/shared/rooms.test.ts`).
- **Voice, Accessibility, Cost & Privacy:** `F`/`J` mutual exclusion & modifier/repeat rejection (`src/client/push-to-talk/ptt-machine.test.ts`); queued RealtimeKit mic convergence (`500` runs, `src/client/room/mic-queue.test.ts`); `StatusAnnouncer` strictly silent during active holds and assistant speech (`src/client/status/announcer-state.test.ts`); `Speech_Rewriter` idempotence and unit stripping (`2,000` runs, `src/shared/speech-rewriter.test.ts`); `TimerRegistry.clearAll()` leaves zero pending timers (`src/shared/timers.test.ts`); cookie isolation & 403 cross-user `ShopperAgent` rejection in Workers runtime (`60` runs, `test/worker/sessions.property.test.ts`); 16:9 Stage scaling (`src/shared/stage-fit.test.ts`); idempotent postal/ZIP normalization & Haversine symmetry/10 km compass projection (`src/shared/area-code.test.ts`, `src/shared/geo.test.ts`); and voice theme phrases (`conversation.test.ts`).

**Did PBT catch issues unit tests missed? Yes—and I proved it empirically.**
In a controlled **mutation study** (`.kiro/evidence/kiro-features.md` §8), I injected **7 realistic implementation bugs** one at a time into modules that already had hand-written example tests. **Hand-written example tests caught 0 of 7; `fast-check` properties caught all 7**, shrinking each to a minimal counterexample:

| Realistic Seeded Bug                                              | Example Unit Tests                            | `fast-check` Property         | Minimal Shrunk Counterexample                                                  |
| ----------------------------------------------------------------- | --------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------ |
| `set quantity` skips catalog check (`add` still checks it)        | **Passed (missed)**                           | **Failed (P2)**               | `set quantity 1` of `"not-a-product"`                                          |
| Selecting `"option 1"` mutates cart directly, skipping yes/no     | **Passed (missed)**                           | **Failed (P1)**               | Choice (Roma vs Cherry) + `"option 1"` mutated cart without `"yes"`            |
| Allergy warning names only the first matching allergen            | **Passed (missed)**                           | **Failed (P4, strengthened)** | Product with `peanuts` + `crustaceans`, shopper allergic to both: only 1 named |
| `shareFee` rounds base share instead of flooring                  | **Passed (`shareFee(1000,3)` still passed!)** | **Failed (Phase 2 P2)**       | \$181.10 split 3 ways no longer summed to total                                |
| `TimerRegistry.clearAll()` cancels timers but leaves keys tracked | **Passed (missed)**                           | **Failed (P8)**               | Single `0 ms` timer                                                            |
| Mic queue starts calls concurrently instead of serially           | **Passed (missed)**                           | **Failed (P7)**               | Press + release while SDK busy -> overlapping calls                            |
| Room marks full at `> 5` instead of `>= 5`                        | *(No example test)*                           | **Failed (Room status)**      | Fresh room hour with 5 people still admitted a 6th                             |

**Even better—mutation testing exposed a weak property of my own:** During the study, the first version of Property 4 *failed to catch* the "only first allergen" bug because every seed catalog item had at most 1 allergen! Seeing that fail motivated me to rewrite Property 4 to generate arbitrary multi-allergen combinations and verify the warning sentence strictly—directly protecting blind shoppers ordering multi-allergen items like Honey Almond Granola (3 allergens). Similarly, mutating Property 3 caught an invented product (`"caviar-gold"`) in just 9 runs.

---

### 8. Repo-Scoped Kiro Memory & Grounded Chat Context (`#File`, `#Folder`)

- **Kiro Memory:** Saved a repo-scoped memory (`virtual-mart-working-rules`, scoped to `github/phenomleads/virtual-mart`) capturing enduring workflow constraints (never delete files, human-owned git commits, `.spikes/` preservation, evidence-first logging) so rules carried smoothly across multi-week Kiro IDE sessions without polluting other workspaces.
- **Grounded Context (`#File`, `#Folder`, Docs `.md` Twins):** Consistently anchored Kiro chat sessions to local primary documentation (`ext-docs/cloudflare-docs/`, Kiro docs `.md` twins, and `scratchpad/hard-rules.md`)—catching real SDK discrepancies directly in `node_modules` and primary docs (such as `@cloudflare/voice` being deprecated in favor of `agents/voice`, RealtimeKit Core SDK requiring `rtk-participants-audio` for playback, and the `2026-10-01` Durable Object pending-I/O eviction flag) instead of relying on stale assumptions.