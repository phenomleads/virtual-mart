# PRD 01: Virtual Mart, scope and decisions log

Status: DRAFT (huddle in progress). Last synced: 2026-11-04. Nothing is final until marked CLOSED.

## 1. Problem and audience

- Who: seniors and people with disabilities (sighted and blind/low-vision) in Canada and the USA, with emphasis on Ontario and California (user, 11-05).
- Why: freezing rain and snowstorms make in-person trips risky (fall injuries for seniors).
- Why online grocery fails them (user thesis, each point needs a cited source before the pitch):
  1. Price (delivery and service fees).
  2. Accessibility (grocery websites hard to use with screen readers).
  3. No social element.
- Business angle: grocers face accessibility complaints/lawsuits (Ontario AODA, California ADA/Unruh). Needs real cited cases.
- Supporting research: VERSE (Univ. of Waterloo + Microsoft Research, ASSETS 2019) surveyed 53 legally blind people. Voice assistants were convenient but weak at deep content and overviews; screen readers gave fine control but were less convenient. VERSE combined both and helped 12 blind screen reader users. Source: https://www.microsoft.com/en-us/research/uploads/prod/2019/07/VERSE_ASSETS_CAMERA_READY_TAGGED.pdf

## 2. Competition fit (source: scratchpad/hard-rules.md)

- Entry: solo, not a student, no Kiroween 2025 registration. Product name: Virtual Mart (working name).
- Target: Overall top 3 OR one category prize, plus bonuses: Best Startup Project, Best Demo, Bonus Blog Prize, Social Blitz Prize (as in `.kiro/questionnaire/submission.md`). No Kiro Crew app was built, so no Crew bonus.
- Category: Frankenstein (CLOSED, D3).
- Theme: Stage One says the Project "reasonably fits the theme". Halloween decor is decorative only, added at the end if needed.
- Trademarks: the rules forbid third-party trademarks in the video ("must not include third party trademarks..."). We go further and use fictional house brands in the whole app.

## 3. Phases

| Phase | Scope | Users |
|-------|-------|-------|
| 1 | Core engine. 2D store UI (no 3D). Voice store assistant, cart, voice chat room. Any request ("tomato") shows matching items on screen while the store assistant speaks a summary: price, unit price, coupon, label warnings | Sighted |
| 2 | One gamified 2D store for everyone (D70): blind, low-vision and sighted shoppers use the same pages; no separate blind app. Better guided voice for blind shoppers, coupons (D73), realistic-leaning game look (D71) | Everyone |
| 3 | As built: 2D store add-ons (D97, D98; `.kiro/specs/phase3-addons/`). The optional 3D store mode with shelves for sighted shoppers (D70) moved to LATER; the 2D store stays the accessible mode and is complete on its own | Everyone |
| Deferred | Riddles/coupons game, delivery and fee splitting, employee training, real checkout, Halloween decor | - |

Core principle (all phases): the voice AI makes decisions and keeps the human in the loop by voice. Example: "Add 2 Sunny Farm tomatoes, $3.49 total? Say yes or no." Nothing changes in the cart without a spoken or keyed confirmation.

## 4. Decisions

| # | Topic | Decision | Status |
|---|-------|----------|--------|
| D1 | Judge access | Site password plus a username of at least 7 letters or digits; at most 15 usernames (D66, was 10). Generous limits: 300 assistant turns and 60 chat room joins an hour per username, 2 tabs per username, 20 tabs total; 10 wrong passwords in 15 minutes locks that IP for 15 minutes (spec Q1, Q16, Q31) | CLOSED |
| D2 | Halloween styling | Decorative only, at the end if needed | CLOSED |
| D3 | Category | Frankenstein (was "Resurrection leaning"); bonuses Best Startup Project, Best Demo, Bonus Blog Prize, Social Blitz Prize (`.kiro/questionnaire/submission.md`) | CLOSED |
| D4 | Platform | Cloudflare (paid) + Neon now. Compare cost with AWS later and switch if cheaper/more accurate. No Cloudflare mention in video/pitch | CLOSED |
| D5 | Stack | TypeScript 5.9, React 19, TanStack Router, Hono on Workers; R3F v9 in phase 3. npm 2026-11-04: typescript latest is 7.0.2; we pin 5.9.3 per user. agents 0.33.0, ai 7.0.163, zod 4.6.7, wrangler 4.157.0, vite 8.3.5, @cloudflare/vite-plugin 1.67.0, hono 4.13.16 | CLOSED |
| D6 | Voice channels | Push-to-talk, two keys, separate store assistant and friends channels, never mixed; store assistant serves one shopper only | CLOSED |
| D7 | Push-to-talk keys | Hold F = store assistant, hold J = friends (home-row keys with raised bumps, found by touch). No arrow keys (reserved for cart navigation), no function keys. Disabled while typing in a text field. Works with VoiceOver on, Quick Nav on or off, no role="application" needed (spike 01) | CLOSED |
| D8 | Catalog data | 10 items. USDA FoodData Central (Foundation Foods / SR Legacy only, not Branded Foods) + Health Canada CNF (OGL-Canada attribution) + fictional house brands + our own prices. No Open Food Facts. As built: Health Canada CNF 2015 only (license confirmed, checklist); USDA was never used because its license page could not be reached; 30 products since phase 3 (D97) | CLOSED |
| D9 | Search store | Start with D1; move to Neon (pgvector + full-text) if D1 limits hurt. As built: the catalog is loaded from D1 and searched in code (0.02-0.16 ms, evidence 11-05); no Neon | CLOSED |
| D10 | 3D assets (phase 3) | R3F primitives + canvas/SVG textures for packaged goods and price tags; CC0 kits (Kenney, KayKit) for organic meshes and shelf frames. Corrected 2026-11-07 (user): AI-generated art IS allowed, as long as it does not copy someone else's artwork; the rules only forbid infringing material ("not violate the intellectual property rights ... copyright, trademark") and third-party trademarks (scratchpad/hard-rules.md). The earlier "no AI 3D generators" was our own choice, not a rule. Every asset's source and licence is still recorded (D71) | CLOSED |
| D11 | Store assistant voice pipeline | Cloudflare first (`@cloudflare/voice`: STT -> LLM -> TTS). AWS (e.g. Nova Sonic) re-evaluated after cost comparison | CLOSED (start), AWS review OPEN |
| D12 | Priorities | Accuracy > cost > latency (user, 11-05). Built for a competition, not thousands of users | CLOSED |
| D13 | Blind mode goal | Guided voice replaces screen reader for the shopping flow; screen reader used for setup; semantic HTML kept as fallback | CLOSED (design details OPEN, see Q-I) |
| D14 | Video | User narrates; script in prd02-video.md | CLOSED |
| D15 | Cart confirmations | Always confirm every cart change by yes/no. When the request is ambiguous, offer numbered options ("Option 1: Sunny Farm tomatoes $3.49/lb. Option 2: cherry tomatoes $4.99/pint") | CLOSED |
| D25 | Naming | "Store assistant" replaces "clerk" everywhere (docs, code, spoken words: "assistant on/off") | CLOSED |
| D26 | Voice pipeline per audience | Cloudflare STT -> LLM -> TTS only for now. Speech-to-speech (Nova Sonic first) evaluated after a working MVP, on accuracy first (same eval as spike 02 plus spoken tests), then cost. S2S models may be less accurate because of their built-in LLM, so it must beat or match the pipeline's accuracy to be used | PENDING (after MVP) |
| D29 | Docs-sync automation | Stop hook running a shell script (no LLM, no state): if code/spike files are newer than every .kiro doc, ask for one more turn to update docs; otherwise silent. If nothing needs recording, the agent adds one line to the Docs sync log in .kiro/evidence/README.md | CLOSED |
| D27 | Latency target | Under 3 s from end of speech to first audio for normal requests; up to 5 s for complex ones. Also say "Let me check" right away while working | CLOSED |
| D28 | Search engine | Not a latency fix: in-code search takes 0.02-0.16 ms. Decide AI Search / Neon on relevance for the real catalog (spike 4) | CLOSED (latency), relevance OPEN |
| D16 | Store assistant LLM | Cheapest capable model first; upgrade only if accuracy tests fail. Spike 02a: cheapest (granite, $0.000057/turn) scored 28/30; glm-4.7-flash 30/30 twice at $0.00017/turn; LLM is ~5% of turn cost (TTS ~80%). User chose glm-4.7-flash (11-05). Latency follow-up found glm and gemma had hidden reasoning on; with it off, gemma-4-26b scored 60/60 at 2.5-2.8 s and $0.00009-0.00013/turn vs glm 28-29/30 at 3.4-10.5 s. Re-decision (11-05): gemma-4-26b with thinking off is primary; glm-4.7-flash is the fallback when gemma errors or returns nothing | CLOSED |
| D24 | Store assistant safety design | LLM proposes, code confirms; yes/no/options handled by code; cart changes in one pure function (ADR002) | CLOSED |
| D17 | Deadlines | Phase 1 + 2 by Sun 2026-11-08. Phase 3 by Sun 2026-11-15. Everything (video, blog, social, submission) by 2026-11-25. Official deadline 2026-12-04 14:00 PT is buffer | CLOSED |
| D18 | Blind mode screen reader role | Store assistant is the main interface; cart changes only by voice. Screen reader used for setup and browsing cart items. While the shopper holds the store assistant key and while the store assistant speaks, the app sends nothing to the screen reader; after the store assistant finishes, one short status line ("Cart: 3 items, $11.20") | CLOSED (design), spike pending |
| D19 | Spikes location | `.spikes/` folder, gitignored, kept (never deleted). Spike code may be promoted into the main app after a review pass; origin logged in evidence. Results recorded in .kiro/evidence and PRD/ADR | CLOSED |
| D22 | Minimum hold | A channel opens only after the key is held 250 ms; shorter taps are ignored (spike 01: taps of 106-179 ms opened channels) | CLOSED |
| D23 | Press feedback | Spoken "store assistant on" / "friends on"; microphone starts recording only after that speech finishes, so our voice is not captured. Spoken "off" on release | CLOSED |
| D30 | Setup phase (pre-join check) | Before entering the store, like Zoom / Meet: (1) Chrome may use the mic, (2) we can hear the shopper (level meter, "Hello Virtual Mart"), (3) the shopper can hear us (Y/N). Every step is spoken as well as shown. On failure: the exact cause (Chrome site block, macOS block, prompt closed, no mic, mic in use, silent mic) with numbered fix steps and an illustration; the page re-checks every 3 s and on permission change. The store page sends the shopper back to setup if setup was not passed in this tab, or the permission is withdrawn, or the call cannot open the mic | CLOSED (built in spike 02b) |
| D31 | Visible pipeline | The store page always shows what is happening: connection, stage (recording / speech to text / assistant deciding / speaking), mic level while talking, live transcript, full conversation, and any error in plain words. Stage line is also a polite live region | CLOSED |
| D32 | Voice call lifetime | One call per F press: the call opens on F (hidden behind the spoken "assistant on") and closes 20 s after the turn ends. No long muted calls (the speech-to-text socket dropped after ~7 min). Cost: speech-to-text is billed only while a call is open | CLOSED (user, 11-05), startup time to measure |
| D33 | Voice cost caps | No call can stay open: browser caps (hold 30 s; end 15 s after release with no turn, 20 s after a turn, 120 s max, tab hidden ends call) and a server cap (150 s, forceEndCall). Worst case per call ~2.5 min x $0.0077 = ~$0.02 of speech-to-text | CLOSED (verified: server cap fired at 150 s) |
| D34 | Push-to-talk mechanism | No mute. Custom audio input sends silence while F is not held, because speech-to-text closes 5 s after audio stops | CLOSED (supersedes mute in ADR001) |
| D35 | Speech-friendly words | Every reply is rewritten just before speech: money, "per lb" -> "a pound", L -> litres, g -> grams. Screen keeps the original text | CLOSED |
| D36 | When a request ends | The F key decides, not pauses: everything said while F is held is one request (long thinking pauses allowed), sent ~1.1-1.5 s after release. Hold cap stays 30 s (D33). Old "Flux ends at a pause" behaviour kept as a switchable mode | CLOSED (verified with a 17.5 s hold with 5 s and 10 s pauses) |
| D37 | **WARNING: no Durable Object bill shocks** (user, 11-05) | Every Durable Object must go idle and stop billing when nobody uses it. Rules: (1) no loops: no self-rescheduling alarms, no `setInterval`, no retry without a cap; (2) every timer is a one-shot `setTimeout` cleared on call end; (3) anything that keeps a DO awake (`keepAlive()`, an open call) has a hard cap (calls: 150 s server cap, D33); (4) WebSockets use hibernation so an open idle page does not bill duration; (5) after every spike/deploy, check DO duration in the GraphQL analytics (`durableObjectsPeriodicGroups`) and record it; (6) the same caps apply to RealtimeKit rooms (participant minutes) | CLOSED (rule); idle-page hibernation check OPEN |
| D38 | Chat room engine | RealtimeKit as the backend and core engine, official Core SDK `@cloudflare/realtimekit` (2.0.4, Apache-2.0, published by Cloudflare's npm accounts). Our code only adds the UI and push-to-talk. Voice-only preset `vm_voice_friend` (view type AUDIO_ROOM) | CLOSED |
| D39 | J key behaviour (re-confirmed by the user 11-07 after the two-laptop test: hear the room only while J is held) | Hold J = your mic is on AND you hear the room. Release J = mic off AND you hear nothing. Store assistant (F) and room (J) audio are never on at the same time. Missing what a friend said while J is up is by design: the transcript has it (D40), and the store assistant's accuracy has priority over the room | CLOSED |
| D40 | Room conversation log | RealtimeKit real-time transcription of what people say in the room (user, 11-05). Billed at Workers AI speech-to-text prices; transcription runs only for participants whose preset allows it (ext-docs/.../realtimekit/ai/transcription.mdx). Cost per talking minute and whether muted time is billed: to measure | CLOSED (choice), cost spike TODO |
| D41 | API token for phase 1 | Use the existing account token (user, 11-05). It lives only in `.env.local` locally and in Cloudflare Secrets Store (bound to the Worker) when deployed (user, 11-05); never committed. Known risk (recorded, not acted on): a Worker that holds the token could leak it through a code bug (for example an error message or a log line that includes request data), and this token can manage everything on the account, which also hosts other projects. Revisit before the judge release | CLOSED (for now) |
| D42 | Naming | The friends voice room is called the "chat room" everywhere; spoken cue "chat room on" (user, 11-05) | CLOSED |
| D43 | Guided first-use tour | Interactive spoken walkthrough after setup (F, J, cart), skippable, replayable; spec Requirement 16; keys, live vs simulated, in-house: spec Q32-Q34 | DROPPED 2026-11-07 (D61) |
| D44 | Secrets in production | Cloudflare Secrets Store (beta, all accounts) bound to the Worker; .env.local for local only (user, 11-05) | CLOSED |
| D45 | Storage | Per-user Durable Object SQLite holds cart, allergies and conversation for 30 days (about 1 MB total, inside the 5 GB included). Catalog in Cloudflare D1; Neon later if needed (spec Q9, Q15) | CLOSED |
| D46 | Chat room | One default chat room for every signed-in user, at most 10 people, warning when full; 20-minute limit on browser and server; transcript kept 1 day; joins and leaves only in the chat log (spec Q2, Q3, Q5, Q6, Q26) | CLOSED |
| D47 | Durable Object connections | No connection open more than 1 hour; the page closes it when the tab is hidden or the computer sleeps; next visit resumes from SQLite (spec Q7) | CLOSED |
| D48 | Allergy profile | The store assistant asks about allergies first, saves them per user, and warns before proposing any product that conflicts. Catalog chosen for allergen variety: dairy, gluten, peanut, tree nuts, egg, soy (spec Q13, Requirement 17) | CLOSED |
| D49 | Confirmation answers | The model decides whether an answer means yes, no, an option or unclear; the cart still changes only in code (cart reducer) after a yes. After 2 unclear answers the question is cancelled (spec Q20, Q23; updates ADR002) | CLOSED |
| D50 | Key precedence | The key held first wins; the other does nothing until it is released. Holding F while the store assistant speaks stops the reply. Spoken cues: "store assistant enabled", "chat room enabled". No stage announcements (spec Q8, Q12; updates D23) | CLOSED |
| D51 | Kiro features before coding | Custom agents a11y-reviewer and cost-auditor; shell-only hooks (shell guard, write guard, session context, verify after each spec task); our own powers cost-guard and vm-voice-a11y in .kiro/powers/ (no third-party powers); steering split into product/tech/structure + fileMatch + manual /rules-check; all 9 properties required; Analyze Requirements before task 2. Kiro artifacts use vendor-neutral names. (user 2026-11-06; .kiro/evidence/research/r02-kiro-features-plan.md K1-K7) | CLOSED |
| D52 | Test and lint tools | Vitest 5.1.0 with two projects: unit (Node, fast-check) and worker (@cloudflare/vitest-plugin 1.6.0, the replacement for deprecated vitest-pool-workers; user 2026-11-06). Lint: oxlint 1.91.0 with all jsx-a11y rules (ESLint 9 is unsupported and the jsx-a11y plugin does not support ESLint 10; ADR001) | CLOSED |
| D53 | Worker secrets allow-list | wrangler.jsonc `secrets.required` lists the only secrets Worker code may read. Without it, local dev loaded every .env.local key (including the account API token) into the Worker env; a test now fails if any credential reaches the Worker | CLOSED |
| D54 | Test online, not on localhost | Latency and model behaviour are judged only on the deployed Worker (spike 02b; confirmed 2026-11-06: local gemma timed out, online 1-3 s). Local dev is for logic and UI only (user, 11-06) | CLOSED |
| D55 | Secret names | VM_SITE_PASSWORD and VM_SESSION_KEY in the shared account Secrets Store; store id never in the repo (user, 11-06). User sets the real site password at the end | CLOSED |
| D56 | Model call limits | 8 s per model turn, 4 s per answer classification, then the fallback once; claim guard blocks model text saying the cart changed (ADR002) | CLOSED |
| D57 | Chat room build | Production RealtimeKit app `virtual-mart` (separate from the spike app), preset `vm_voice_chat` (AUDIO_ROOM, no video, no screenshare, no text chat, transcription on), one meeting "Virtual Mart chat room". Join tokens minted by the Worker with the account token in Secrets Store as VM_RTK_API_TOKEN (D41). Admission one at a time in the Registry with 30 s reservations so the room never exceeds 10. Server cap: one-shot Agent schedule 20 min after each join, then the kick endpoint. Transcript lines kept only in the page | CLOSED |
| D58 | Setup in two steps | Speaker step removed; shopper starts and stops the recording; pass kept in memory, not sessionStorage (user, 11-06) | CLOSED |
| D59 | Pending I/O must not keep objects awake | Compatibility flag `durable_object_io_tasks_do_not_prevent_eviction` in wrangler.jsonc. Reason: the 2026-10-01 default keeps a Durable Object in memory and billed for up to 15 min per pending I/O task after its client is gone; a store socket cancelled while opening kept ShopperAgent awake 15 min with 0 ms CPU (reproduced twice, fixed, re-tested; evidence README 2026-11-07, ADR001 rule 6) | CLOSED |
| D60 | Browser automation | Playwright, not Puppeteer (user, 11-07: Puppeteer only if it has a feature Playwright lacks; none needed). Scripts use playwright-core 1.65.0 with the installed Chrome; the a11y-reviewer agent gets @playwright/mcp 0.0.84 (both Apache-2.0). Kiro lists both Chrome DevTools MCP and Playwright MCP in its MCP directory. Chrome DevTools MCP 1.12.0 is also in the workspace `.kiro/settings/mcp.json` (added by the user, 11-07) for Lighthouse and accessibility-tree checks from chat; its fake microphone records silence, so it stops at setup (accepted) | CLOSED |
| D62 | Idle tabs | Both a browser timer and a server timer (user, 11-07). Browser: 30 min without a key press or click pauses the store (disconnect, spoken message, next key reconnects). Server: two one-shot alarms per connect (31 and 61 min) close idle (30 min) or 1-hour-old sockets, cancelled when the last tab closes, never rescheduled. Reason: an idle tab costs almost nothing (it hibernates) but holds one of 20 tab slots | CLOSED |
| D63 | Private site | Not indexable (user, 11-07: "we want this to be private and not indexable by google"; no SEO work). noindex header on every page, robots meta tag, robots.txt disallow all | CLOSED |
| D64 | Chat room talk limit | One J hold may last 10 minutes (user, 11-07: it cut off too soon; was 30 s, shared with F). F stays 30 s per request. At the limit: "That's 10 minutes of talking. Hold J again to keep talking." The 20-minute room visit cap is unchanged | CLOSED |
| D65 | Phase 2 look | Game-like 2D store, a little cartoonish and a little realistic, added to phase 2 next to blind mode (user, 11-07). Style, assets and licences: open until phase 2 starts | REPLACED by D70-D72 (11-07) |
| D66 | Username limit | 15 names (user, 11-07; was 10). The chat room stays at 10 people and the store at 20 open tabs | CLOSED |
| D67 | Deleting usernames | `node scripts/users.mjs list` and `delete <name> ...` (asks you to type "delete"). Deleting removes the name and that shopper's cart, allergies and conversation (the agent's storage), and takes them out of the chat room. Protected by an admin token in Secrets Store (VM_ADMIN_TOKEN) and .env.local; the store page never sees it. One-time setup: `SECRETS_STORE_ID=... node scripts/users.mjs setup`, then deploy | CLOSED |
| D68 | Chrome DevTools MCP and VoiceOver | The MCP server's hidden Chrome is the same app as the shopper's Chrome and stopped VoiceOver working in it on the Mac (user, 11-07). It affects only this Mac, not shoppers or the Windows laptop. Updated 11-09 (user): keep using it for the agent's own tests (a11y-reviewer's live walk); when the agent is done it says so, and the user turns the `devtools` server off and quits and reopens Chrome before a VoiceOver test | CLOSED |
| D69 | Chat room limits | Confirmed by the user 11-07: leave the room after 10 minutes without J (frees one of 10 places, stops per-minute billing for someone who walked away); 20 minutes in total, enforced by the server too | CLOSED |
| D70 | Two modes, one app (user, 11-07) | 2D gamified store: for everyone, including blind shoppers (screen reader and voice). 3D store: optional mode for sighted shoppers only, later phase. Same store data, cart and voice in both; nothing exists only in 3D | CLOSED |
| D71 | Phase 2 art | Realistic-leaning game look (user's sample 2). Three-way comparison, best one wins with no preference (user, 11-07): Kenney (CC0), KayKit (CC0), and images the agent generates with a Workers AI text-to-image model whose licence allows open-source publishing (licence check first). Only CC0 or self-made art; licence and source recorded per asset; no copies of others' artwork, no real brands | CLOSED (comparison pending) |
| D72 | 2D layout | Three columns: left = talk (tabs: store assistant, chat room), middle = products for the current request (types, allergens, price, unit price, grams, coupons), right = cart, always visible. More on screen is fine for now; trim later (user, 11-07) | CLOSED (details OPEN) |
| D73 | Coupons (moved from Deferred into phase 2, user 11-07) | Stored in D1 with the products, each with an expiry date; applied automatically, no action by the shopper; shown on products, in the cart and at checkout; the store assistant can list them. Fixed expiry dates in D1, chosen to last past the end of judging (after December 2026) (user, 11-07) | CLOSED |
| D76 | Store assistant name | No name: always "store assistant" (user, 11-07) | CLOSED |
| D77 | Allergen labels | Only standard lists, never made up: Health Canada's priority food allergens (and the US FDA major allergens for US shoppers); product data must cite its source | CLOSED |
| D78 | Chat room people | No faces or photos; names only (user, 11-07) | CLOSED |
| D79 | Cart and checkout (moved into phase 2) | Checkout is its own screen: review every item one last time, then place the order. Payment: pay on delivery, or a fictional credit card option; no real payment provider. Delivery with friends: a group delivery that neighbours can join to share the delivery fee (user, 11-07; was deferred "delivery and fee splitting"). Rules: D82 | CLOSED |
| D80 | Product cards | Text is the real content (name, price, unit price, grams, allergens, coupon, expiry) and pictures are required too (user, 11-07) | CLOSED |
| D74 | Screen sizes | Not blocking any screen. The app keeps its own aspect ratio and scales to fit the screen, never stretched or squashed (user, 11-07). Fit to screen with empty bars at the edges (letterbox); browser zoom not handled specially (user: do not worry about zoom) | CLOSED |
| D75 | Deadlines | D17 dates are soft (user, 11-07): getting it right and winning first place come first | CLOSED |
| D81 | Block party: why it exists (user, 11-07) | The chat room is renamed "Block party" (user: "for now"). It is for friends and neighbors: shoppers invite neighbors to share one delivery and split the fee. The store benefits because more deliveries go out together at the same time of day, and it may waive or reduce each person's separate delivery fee. The spoken cue is "block party enabled". Code names (RoomController, /api/room, RealtimeKit meeting) stay | CLOSED |
| D83 | Language | American English everywhere: screens, speech, docs from now on (color, liters, neighbors, canceled). Proper names keep their spelling. Earlier docs are not rewritten | CLOSED |
| D82 | Phase 2 answers (user, 11-07) | 16:9 at 1920x1080; cart buttons change the cart at once with a status line; Health Canada allergens only; about 50 products, 6 cards at a time; group delivery $10.00 split, at most 10 members, open 30 minutes; "Your orders" kept 30 days. Details: phase 2 requirements | CLOSED |
| D84 | 2D look (mock review, user 11-07) | Dark slate and gold theme; 6 product cards; search box in the middle pane for shoppers who do not want to talk. Mock contrast check: every text pair at least 4.5:1, borders and focus at least 3:1 (Add to cart green darkened to pass) | CLOSED |
| D85 | Press-to-talk buttons (user, 11-07) | Gold microphone button for the store assistant, blue for the block party: press to start talking, press again to stop and send. Same rules as holding F or J: same limits (30 s, 10 min), first channel wins, hear the block party only while it is on (D39) | CLOSED |
| D86 | Tabs and channels (user, 11-07) | Switching tabs turns off the channel that was on (as if released, so what was said is sent). Holding F or J switches to its tab. Keys: the one held first wins. Catalog starts with 10 products, more later | CLOSED |
| D87 | Checkout and group delivery as built (11-07) | Checkout and Your orders are screens inside the store page (Talk panel stays, so voice keeps working). Delivery: alone $10.00, start a group (open 30 minutes, up to 10 neighbors), or join one; share by join order, recomputed when orders are viewed; leaving gives your order its own $10.00 delivery. Payment: pay on delivery or "Demo card ending 4242", no card data. Voice: "check out" -> code asks "Place your order now, delivered to you alone ...? Say yes or no" (group delivery only on the Checkout screen). Block party gets a notice when a group opens or gains a member (RealtimeKit broadcastMessage) | CLOSED |
| D88 | Shutdown re-test (user, 11-07) | Tab close, browser crash and idle tab all leave the Block party (8 s, 13 s, 10 min). The server's 20-minute cap was broken (kick by username removed nobody) and is fixed and re-tested (removed at exactly 20 min). Durable Objects all went back to sleep. Accessibility: 0 axe-core violations on all 7 screens after one fix | CLOSED |
| D89 | Fixes after the user's run 1 (11-08) | A clear new request ("do you have ...", "show me", "looking for") replaces a waiting cart question; the allergy question is asked again first. Search ignores amount and request words ("two" had matched "2% milk"). Connection problems clear when the store reconnects; the store still disconnects at once when Chrome is hidden (user). Screen reader: "Store assistant on / off", "Block party on / off"; the status line moved outside the scaled stage. Ontario HST 13% on items and delivery (demo rate; real groceries are mostly zero-rated). Delivery by the end of the day; the first reply of the day says an order from today is on its way. A group delivery's 30-minute join window restarts with each new neighbor (option a); joining never depends on talking | CLOSED |
| D90 | Neighborhood rooms (user, 11-08; built and live 11-09) | Four fixed rooms: Toronto Downtown, Toronto North, Toronto West, Toronto East, each with its own Block party voice chat (its own RealtimeKit meeting). Why fixed locations: each store sets its own delivery areas so that bulk delivery is cost-efficient for both the store owner and the customers (one truck, one area, one time). A room's hour starts when the first person enters (it ends on the whole minute, 59-60 minutes later, so every time shown is exact); everyone sees the clock on the dashboard and in the Block party tab. At most 5 people per room (user, 11-08; was 10). Entering holds a place until the hour ends, also after checkout; a shopper may leave before checking out, which frees the place. No new people in the last 10 minutes; a refused shopper is told when the room opens again, and the dashboard says so (shown and spoken) when it does, from a browser timer (no server timer). At the end of the hour the room's orders go to the store together and the $10.00 fee is split among them in checkout order (a shopper alone in the room pays $10.00); anyone who did not check out is out of the room, keeps the cart, and must enter a room again. Orders are final once placed. Everyone in the room sees each member's order items (demo for judges). Deliver alone ($10.00) is always offered. One store tab per username: a new tab closes the old one with a message. Outside a room, J says "Choose a room first to talk with your neighbors". Voice: the server removes the shopper from the room's voice chat when the hour ends (was 20 minutes); the browser leaves the voice chat after 10 minutes without J, and the room place is kept. Shared room log: each page sends only its own finished transcript lines, the server tags them with the username and keeps them for the hour (deleted after 1 day); a page loads the log when it opens or the Block party tab is shown and merges it with what it heard. Replaces the open group deliveries of D87/D89. Rejected: open groups with a 30-minute window, invite-only groups, canceling a whole group | CLOSED |
| D91 | Family viewers and personal rooms (user, 11-08) | LATER: a senior lets family see their orders; the user is thinking of a personal room per user for family members in different places, in addition to the 4 neighborhood rooms | LATER |
| D92 | Dashboard (user, 11-08; built and live 11-09) | Sign-in goes to the dashboard: the 4 rooms with clock, head count and Enter / Move / Leave; past orders (30 days) with the room share now, final at the room's end; allergy checkboxes (saved to the shopper's assistant, so the store warns at once); New order (microphone setup if this tab has not passed it, then the 3-column store). The store links back to it; its own orders screen is gone. Later: the room picker also in the Block party tab | CLOSED |
| D93 | Block party transcription cost (measured 11-08; decided by the user 11-08) | Live transcription bills every connected minute, muted or not: $0.0184 per participant-minute, 36x the voice price. Decision: keep live transcription (user: "we need live transcription"). Worst case with 5 per room: 4 rooms x 5 people x 60 minutes = $22.08 an hour; the voice chat ends at the room's end and after 10 minutes without J, which bounds it. Rejected: transcription off, transcription after the meeting | CLOSED |
| D94 | Allergies always current; dashboard look (user, 11-09) | The store assistant checks every product against the saved allergy list as it is now: (1) the list is read from saved state at the start of every turn, and the model's rules say it overrides the conversation; (2) after any change (dashboard or voice) the next turn gets no old conversation, and a waiting cart question is asked again with the new warnings before a yes counts; (3) a dashboard save while a turn runs is never overwritten: that turn applies nothing and asks the shopper to ask again; (4) by voice, code (not the model) reads the list back ("what are my allergies") and works out a change ("I'm also allergic to sesame", "not eggs any more", "no allergies") from the saved list, then saves it only after a yes; the model may not claim it saved allergies (guard). The store page announces a changed list once and its warnings change at once. Dashboard: same Stage and dark theme as the store, top bar with New order, rooms as 2 x 2 cards (state chip, clock, seats), orders, allergy chips. Store: large "← Dashboard" back button at the top left (the footer and cart links removed) | CLOSED |
| D95 | Store layout clean-up (user, 11-09) | Store top bar above everything: large "← Dashboard" back button, the shopper's room and minutes left (or how to choose one). The bottom bar is gone: sign-out lives on the dashboard; the picture credit (FLUX.1 schnell) is no longer shown in the app. The Canadian Nutrient File credit required by the Open Government Licence - Canada moved to the dashboard footer, pending the user's choice of place. Product cards grow with their text and the card list scrolls (nothing cut off); numbered pages (Previous, 1, 2, Next) replace "Show the next 4" and the fictional-brands line. Releasing F or J speaks "store assistant disabled" / "block party disabled", like the "enabled" cue at the press (our speech, not VoiceOver) | CLOSED |
| D96 | Kiro hooks, agents and MCP in daily work (user, 11-09) | Each one targets a problem this project has had. Hooks (shell only, no credits, hard blocks only, never "ask"; tests: `.kiro/hooks/scripts/test-hooks.sh`, 63 cases): safety-guard (deletes, destructive git, commit and push are the user's, `git add -A`, staging .spikes/.env/mcp.json, formatters without file paths, printing secrets, /tmp, system Node), write-guard (deletes, .dev.vars, .env, .git, outside the project, generated files), deploy-gate before (power checks and type check block a bad deploy) and after (live build check), standing-rules after compaction, observability-read-only (the observability MCP may only read). Agents: cost-auditor (pre-deploy cap review; post-deploy usage through the observability MCP), a11y-reviewer (code review plus a keyboard walk of the live site through Chrome DevTools MCP, Playwright MCP as backup), rules-auditor (submission files against quoted rule lines). MCP: Chrome DevTools MCP (D68) and the observability MCP (the platform's own remote server, read-only, inside cost-auditor only). Not used: spec/steering sync hooks (user). First runs 11-09: cost-auditor found 5 caps that were named but not enforced (call cap not cleared when a socket closes mid-call; a voice-chat join that finished after the tab was hidden; dashboard timers running while hidden and re-arming; a room load starting timers after a pause; setup mic retries without a maximum), all fixed; a11y-reviewer found 13 keyboard and screen reader problems (focus lost after Back to the store, Coupons, Next on the last page and removing a cart line; no arrow keys between cart lines; Talk panel not reachable; page change not announced; symbols read aloud; tab title left from setup), all fixed and re-checked live; rules-auditor listed the submission gaps for the user | CLOSED |
| D97 | Phase 3 add-ons (user, 11-19 to 11-21) | Eleven 2D store add-ons (`.kiro/specs/phase3-addons/`; AI Search dropped): (1) Built-in Ontario FSA (`K,L,M,N,P`, 520 entries from Statistics Canada 2021 Census FSA Cartographic Boundary File `lfsa000b21a_e.shp`, Open Government Licence - Canada) and California ZCTA (`900-961`, 1,802 entries from US Census Bureau 2024 ZCTA Gazetteer `2024_Gaz_zcta_national.txt`, public domain) center lookup in `src/shared/area-table.ts` (generated by `scripts/geo/build-area-table.py`, protected by `write-guard.sh`, $0 runtime cost, credited in Dashboard footer); (2) F1 Private rooms (`p_<creator>_<startedAt>`) next to the 4 fixed Toronto rooms (replaced by public rooms, D98), 3-40 char name, at most 1 active private room per creator, 1-hour clock ending on the whole minute, max 5 seats (at most 4 invitees at creation), allowlist in `Registry.private_room_allowed` (no auto-move, no removal, non-invitees see only `{ key, invitedOnly: true, creator }`), self-drawn 10 km SVG `RadiusMap`, and per-creator reusable RealtimeKit meeting in `Registry.user_meetings` (at most 15 meetings); (3) F2 Light and dark mode on every page (Login, Setup, Dashboard, Store, Checkout) with dark default (`vm_theme` in localStorage, `data-theme` on `<html>`), shared `ThemeToggle`, voice command `themeTalk` in code, and 98 contrast pairs checked by `vm-voice-a11y` (`body` pairs >= 7:1 AAA); (4) F3 Catalog growth in `migrations/0005_catalog_expand.sql` (inserts only: 20 new products = 30 total, 6 new coupons expiring Feb-Mar 2027 = 12 total, 9 categories keeping `"Dairy"` separate, all 12 Health Canada priority allergens, real CNF 2015 `FoodID`s, using the 4 existing fictional house brands `Sunny Farm`, `Lakeview`, `Maple Ridge`, `Green Valley` and reusing existing product images for this round, later replaced by 20 new pictures, D98); (5) F4 Block party `.go-dash-btn` link to `/dashboard?focus=rooms` when in no room; (6) F5 Microphone selector (`vm_mic` in sessionStorage; RealtimeKit `Self.getAudioDevices()` and `Self.setDevice(device: MediaDeviceInfo)` in `@cloudflare/realtimekit/dist/index.d.ts:3635-3639` switches J to the chosen device before `enableAudio()`, while F and Setup use `{ deviceId: { exact } }` with fallback to default); (7) F6 `watchMicPermission` listener on Setup and Store; (8) F8 3-second one-shot `"One moment."` filler (`withInterim`) around `classifyAnswer` and `classifyAllergyChange`; (9) F9 bare `"yes"` follow-up (`isBareYes` / `resolveBareYes`) in code; (10) F10 live `#mic-level` meter on Store Talk panel while recording; (11) F11 6 custom Setup failure SVGs in `public/setup/` and `<details className="tech-details">`; (12) F12 Setup `h1` focus on initial mount and `vm_signed_in=1` cookie so `/login` logs 0 console errors while `/api/session` keeps answering 401 when unsigned | CLOSED |
| D98 | Phase 3 refinements while building (user, 11-23 to 11-24) | Recorded as phase 3 Addendum A items A1-A9 and task 11 (`.kiro/specs/phase3-addons/`). (1) Rooms by city: the 4 fixed Toronto rooms are replaced. Dashboard Step 1 switches between Toronto and San Francisco, Step 2 is a `<select>` of 11 curated areas (`CURATED_AREAS` in `src/shared/rooms.ts`: 6 Toronto FSAs, 5 San Francisco ZIPs), Step 3 a Public / Private `<select>`; public rooms (`pub_<area>_<time>`) are created on demand. (2) A new public room is refused in the same area or within 10 km (`PUBLIC_ROOM_OVERLAP_KM`) of an open one, and the message names that room. (3) One reusable RealtimeKit meeting per curated area in `Registry.area_meetings` (at most 11). (4) Option 2B: the browser mutes at once on J release and leaves the meeting 2 s later (`ROOM_AFTER_RELEASE_MS`); the server also kicks the participant on POST /api/room/leave and when `closeIdleConnections()` closes the last idle socket (ADR001 rule 8). (5) Option 1B: Setup is driven by the microphone permission; a returning shopper with permission granted skips it, and a "Test microphone" link opens it. (6) Pressing Command (Meta) on macOS releases a held J (`ptt-machine.test.ts`). (7) The Dashboard announces through the StatusAnnouncer only, with no browser speech (`ThemeToggle speak={false}`). (8) Store details: the store chat persists until an order is placed; "Tax (13%)"; room times in ET and PT; a "Show all" button; scrollbars always visible. (9) 20 new FLUX.1 schnell pictures (`scripts/art/gen-products.mjs`, `migrations/0006_product_images.sql`), 30 distinct. (10) Custom domain https://virtual-mart.phenomleads.com (wrangler.jsonc routes) | CLOSED |
| D61 | Guided tour | Dropped (user, 11-07: "drop it"); replaces D43. The opening message on the store page explains F and J | CLOSED |
| D21 | Secrets/config files | `.env`, `.env.local`, `.env.<env>`, `.env.<env>.local`; no `.dev.vars` (Cloudflare skips .env files when .dev.vars exists). Only `.env.example` committed | CLOSED |
| D20 | Supported platform | Desktop Chrome on Windows or macOS (user, 11-05; was macOS only). VoiceOver is the only screen reader tested so far; Windows screen reader is spec open question Q30 | CLOSED |

## 5. Question log

| Date | Question | Answer |
|------|----------|--------|
| 11-04 | Category? | Resurrection leaning, kept open |
| 11-04 | Bonus eligibility? | Startup yes (user handles), no 2025, solo, not student |
| 11-04 | Judge access? | Shared credentials + rate limiting |
| 11-04 | Store assistant vs friends voice? | Separate push-to-talk keys and channels |
| 11-04 | Hero demo? | Problem slides -> sighted demo -> short blind demo -> why Kiro |
| 11-04 | Catalog source? | USDA FDC + CNF + fictional brands, 10 items |
| 11-04 | Search store? | D1 first, Neon if needed |
| 11-04 | 3D assets? | Primitives + canvas textures + CC0 |
| 11-04 | Voice pipeline? | Cloudflare first, AWS later after cost comparison |
| 11-04 | PTT keys? | Space / V |
| 11-04 | ext-src in git? | Already ignored (.gitignore: `ext-src/`) |
| 11-04 | Narrator / name / startup site? | User narrates / Virtual Mart / user handles startup |
| 11-04 | Build order? | Phase 1 no 3D, phase 2 blind, phase 3 3D |
| 11-04 | Screen reader vs store assistant voice? | Store assistant talks; screen reader quiet during push-to-talk and store assistant speech; screen reader for cart browsing |
| 11-04 | Blind push-to-talk? | Hold a key; letters or arrows, no function keys |
| 11-04 | Confirm cart actions? | Always yes/no; numbered options when ambiguous |
| 11-04 | Store assistant LLM? | Cheapest first |
| 11-04 | Deadlines? | P1+P2 Nov 8, P3 Nov 15, all done Nov 25 |
| 11-04 | Next step? | Read Kiro docs, then spikes outside main tree |
| 11-04 | PTT keys? | F = store assistant, J = friends; arrows for cart; spike to confirm |
| 11-04 | Spike location? | `.spikes/` in .gitignore |
| 11-04 | Screen reader to test? | Built-in VoiceOver in Chrome on Mac only |
| 11-04 | Secrets guard hook? | Removed. It blocked normal file edits; agent may read .env.local. Better hooks later |
| 11-04 | Node tooling? | mise + pnpm/npm |
| 11-04 | Spike 01 result? | F/J work with VoiceOver, Quick Nav on/off; search box ignores them |
| 11-04 | Accidental taps? | Ignore holds under 250 ms (D22) |
| 11-04 | Press feedback? | Spoken words, record after they finish (D23) |
| 11-05 | Proceed with spikes? | Yes; spike 02a run, model choice and latency now open |
| 11-05 | Name? | "Store assistant", not "clerk" (D25) |
| 11-05 | Model? | glm-4.7-flash for now (re-decision requested after latency findings) |
| 11-05 | Latency fix? | Both: faster turn + "Let me check" (D27) |
| 11-05 | S2S? | Test S2S for judges; STT-LLM-TTS locally; compare cost (D26) |
| 11-05 | Need a search engine for speed? | No, search is 0.02-0.16 ms (D28) |
| 11-05 | Docs-sync automation? | Cheapest: stateless Stop shell hook (D29) |
| 11-05 | Model re-decision? | gemma primary, glm fallback (D16) |
| 11-05 | Next step? | Cloudflare only; Nova S2S pending after MVP; accuracy > cost > latency (D12, D26) |
| 11-05 | Mic did not work in spoken test | Build a setup phase that checks mic + speakers before entry, with spoken and illustrated fix steps (D30) |
| 11-05 | Drawings or screenshots? | Keep drawings |
| 11-05 | Store page did not use mic; show what is happening | Fixed connect-before-start; show stage, pipeline steps, level, live transcript, conversation (D31) |
| 11-05 | Commit? | Commit .kiro, .gitignore and the trashed docs only; never commit .spikes/ (commit e0440f5) |
| 11-05 | Fix for "speech recognition connection lost" | Option 2: one call per F press (D32) |
| 11-05 | Finish spike or build? | Finish: silence instead of mute (D34) + safe cost caps (D33); then review open phase 1 spikes |
| 11-05 | Request cut off at a pause; "lb" | F release ends the request, keep old mode (D36); hold cap 30 s; speech rewrite (D35) |
| 11-05 | Next? | RealtimeKit friends-room spike, then phase 1 spec |
| 11-05 | Store assistant status? | Works; spike 02b closed |
| 11-05 | Durable Object cost? | WARNING rule: no loops, every DO shuts down cleanly, caps everywhere (D37) |
| 11-05 | Room UI kit or core? | RealtimeKit is the engine; start with the official Core SDK, only our UI on top (D38) |
| 11-05 | J behaviour? | Hold = talk and hear; release = hear nothing; never with assistant audio (D39) |
| 11-05 | Room log? | Transcription (D40, option 2) |
| 11-05 | Spike 03 attempt 1: no audio | One laptop can't hold J in two windows; added test-only listen flag |
| 11-05 | Spike 03 attempt 2: still no audio | Core SDK needs the official audio component; mic calls queued; deployed public links for two laptops |
| 11-05 | Missing friend audio while J up? | By design; transcript covers it; assistant first (D39) |
| 11-05 | Spike 03 result? | Works on two laptops; spike 03 closed. Asked: ready for phase 1? |
| 11-05 | Delete spikes? | Delete on Cloudflare, keep all local code (done) |
| 11-05 | Separate token? | Use the existing token for now (D41) |
| 11-05 | USDA site unreachable for user too | USDA license stays OPEN; CNF proposed as primary source |
| 11-05 | Next | Wrap up docs; user enables spec mode, then phase 1 spec |
| 11-05 | 34 spec open questions | All answered; see requirements.md decisions and PRD01 D1, D45-D50 |
| 11-05 | 20 people vs 10 usernames; D1 vs DO | 2 tabs per username share one assistant and cart (20 people max); user data in Durable Object SQLite, shared data (catalog, allergens) in D1; model reads yes/no answers |
| 11-05 | Spec review comments | Canada + USA (Ontario, California); Chrome on Windows or macOS; chat room naming (D42); guided tour (D43); Secrets Store (D44); login method open (Q31) |
| 11-05 | Open questions | 34 questions in .kiro/specs/phase1-core-engine/requirements.md, each with example, options, recommendation |
| 11-06 | Use Kiro features before coding? | Yes, all recommendations: K1-K7 (D51) |
| 11-06 | Third-party powers? | No; build our own inside .kiro/powers/ (D51) |
| 11-06 | Agent name? | "cost-auditor", not tied to the hosting vendor (D51) |
| 11-06 | Worker test runner? | @cloudflare/vitest-plugin, not the deprecated vitest-pool-workers (D52) |

## 6. Checklist

| Item | Status |
|------|--------|
| PRD01, PRD02 (video), steering, evidence log | DONE |
| ADR001 platform | DONE (draft) |
| Read Kiro docs: specs, PBT, steering, hook types, custom agents, memory, powers, Crew apps | DONE (plan in prd03-kiro-features.md) |
| Read Kiro docs: Crew app manifest/SDK, workflows, skills | NOT NEEDED: no Kiro Crew app built (D3) |
| docs/kiro/agents.md and hooks.md removed by user; use docs/kiro/index.md only | DONE |
| Repo memory "virtual-mart-working-rules" saved (tag virtual-mart) | DONE |
| Cloudflare credentials in repo-root `.env.local` (CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN); gitignored, never committed; account-owned token verified active | DONE |
| Check API token permissions (Workers, DO, Workers AI, RealtimeKit) | DONE: all four used by the spikes and the live app (D41) |
| Node for agent shells: `mise exec node@24` (resolves v24.21.0, npm 11.19.0); pnpm needs node on PATH so run it through mise too | DONE |
| Useful hooks (typecheck/lint after agent edits, tests after spec tasks, docs-sync reminder on Stop) | DONE: designed with the user; final set in D96 |
| Spike 01: VoiceOver in Chrome + hold F/J | DONE, PASS - .kiro/evidence/spikes/spike01-ptt-keys.md |
| Minimum hold time before a channel opens (accidental taps) | DONE -> D22 |
| Earcon vs spoken "store assistant on" at key press (mic would pick up our speech) | DONE -> D23 |
| License proof: CNF 2015 on open.canada.ca | DONE: license_id `ca-ogl-lgo`, "Open Government Licence - Canada" (open.canada.ca CKAN API, 11-05) |
| License proof: Statistics Canada 2021 Census FSA cartographic boundary file (`lfsa000b21a_e`) | DONE 2026-11-21: "Open Government Licence - Canada" (`http://open.canada.ca/en/open-government-licence-canada`), verified on `https://www12.statcan.gc.ca/census-recensement/2021/geo/sip-pis/boundary-limites/index2021-eng.cfm?year=21` and `lfsa000b21a_e.xml` |
| License proof: US Census Bureau 2024 ZCTA Gazetteer file (`2024_Gaz_zcta_national.txt`) | DONE 2026-11-21: US Federal Government Public Domain (17 U.S.C. § 105, `https://www.usa.gov/government-works`), verified on `https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html` |
| License proof: USDA FDC CC0 on an official USDA page | CLOSED, NOT NEEDED: USDA data is not used; the catalog uses CNF only (D8). History: fdc.nal.usda.gov timed out and data.nal.usda.gov did not resolve, for the agent and the user (11-05); site may be down or moved. Proposal: make the Canadian Nutrient File (OGL-Canada, confirmed) the primary nutrition source; it is largely derived from USDA SR up to SR27 (Health Canada CNF FAQ). Re-check USDA later |
| Problem statement evidence (StatCan, CNIB, AODA/ADA grocery cases) | TODO |
| Spike 02a: store assistant LLM accuracy + cost, 5 models (text) | DONE - .kiro/evidence/spikes/spike02-store-assistant-llm.md |
| Spike 02b: voice agent on Durable Object - text turns 15/15, decision median 1.8 s / p90 3.4 s, CPU max 41 ms | DONE (text) - .kiro/evidence/spikes/spike02b-store-assistant-voice.md |
| Spike 02b spoken test: first attempt failed, microphone not available in Chrome (user, 11-05) -> built setup phase (D30) | DONE |
| Spike 02b spoken test, attempt 2: setup passed, store page never opened the mic (startCall before WebSocket connected; library returns silently) -> fixed + pipeline/chat display added | DONE |
| Spike 02b spoken test, attempt 3: STT socket lost after a ~7 min muted call; F dead afterwards -> one call per F press (D32) | DONE (fix deployed) |
| Spike 02b spoken test, attempt 4: turn 1 completed (first audio 659 ms after release); Flux STT closes 5.0 s after audio stops, so mute-based push-to-talk cuts replies and kills the call | DONE (finding) |
| Push-to-talk by sending silence instead of muting (custom VoiceAudioInput) | DONE: STT stayed up 150 s with silence vs dropped at 5.0 s without (keepalive test) |
| Spike 02b spoken test, attempt 5: repeated F presses, full reply playback, STT accuracy ("Tomatoes available."?) | DONE: attempt 6 passed (user, 11-05) |
| Q-Y setup illustrations | DONE: keep drawings (no third-party trademarks) |
| Microphone choice inside the app: VoiceClient always opens the default mic (agents/dist/voice/client.js _startMic), so picking a device needs a custom VoiceAudioInput | DONE 2026-11-21 (Phase 3 F5, D97): `mic-device.ts` (`sessionStorage` `vm_mic`), `PushToTalkInput.start()`, `requestMic(deviceId?)`, and `RoomController` (`meeting.self.setDevice`) |
| Delete spike Worker vm-spike-store-assistant after spike 02b | DONE (11-05, wrangler delete; URL 404). Local code kept in .spikes/ |
| "What's in my cart?" answered in code (3.4 s with the model) | DONE (Phase 1) |
| Speech-friendly text before TTS ("per lb" -> "a pound") | DONE (D35) |
| Request cut off at a pause while F held | DONE (D36, hold mode) |
| After the assistant lists products in its own words, "yes" has nothing to confirm (attempt 5, turn 2) | DONE 2026-11-21 (Phase 3 F9, D97): `isBareYes` / `resolveBareYes` in code |
| Spike 02b spoken test, attempt 6: hold mode with real voice | DONE: user confirmed "chat assistant works" (11-05). Spike 02b CLOSED |
| Spike 03 chat room (RealtimeKit Core SDK) | DONE, PASS on two laptops (11-05) - .kiro/evidence/spikes/spike03-friends-room.md |
| RealtimeKit server-side cap on room time (spike uses browser caps only) | DONE 2026-11-07: kick by participant id, tested with room-shutdown.mjs nocaps; end-of-hour alarm since D90, leave and idle kicks since D98 (ADR001 rule 8) |
| Room transcription (D40): enable on the voice preset, measure cost per talking minute and muted-time billing | DONE 2026-11-08: measured; muted minutes are billed too; kept (D93) |
| Product question: with "hear only while holding J", a friend who talks while you are not holding J is missed | CLOSED: by design (user, 11-05); the room transcript holds what was said (D40); the store assistant takes priority |
| Delete spike Worker vm-spike-friends-room and the RealtimeKit spike app after spike 03 | DONE (11-05): Worker deleted (URL 404). RealtimeKit API has no delete-app method (apps: list, get, update, create), so all 3 spike meetings set INACTIVE; empty app `vm-spike-friends-room` remains (free; user can delete in dashboard). Local code kept |
| Dedicated least-privilege API token (Realtime + Workers AI only) before any Worker holds a token | POSTPONED: user chose the existing token for now (D41) |
| Verify an open-but-idle store page lets the Durable Object hibernate (no duration billing) | DONE 2026-11-07: socket client 65 min idle = 3.6 s active, 0.46 GB-s. A cancelled socket upgrade kept an object awake 15 min (0 ms CPU); reproduced, fixed with D59, re-tested (1.4 s). Real Chrome 65 min run: evidence README |
| Store assistant latency 7 s with the accurate models | DONE: hidden reasoning + 2 model calls; 2.5-2.8 s with gemma, thinking off (spike02 addendum) |
| "Let me check" spoken filler while the assistant works (D27) | DONE (spike 02b; first sentence of every model turn) |
| S2S cost research (Cloudflare, Nova Sonic, OpenAI, Gemini, xAI) | DONE (desk) - .kiro/evidence/research/r01-speech-to-speech-costs.md |
| S2S spike: Nova Sonic accuracy (spike 02 eval + spoken tests), cost (tokens per second), Worker compatibility, push-to-talk fit | PENDING (after MVP) |
| Docs-sync automation | DONE, later retired: Stop hook docs-sync-check (D29); the hook file is no longer in .kiro/hooks/ (final set D96); the script stays in hooks/scripts/ |
| glm fallback when gemma errors or returns nothing (D16) | DONE (spike 02b; not triggered in 10 model turns) |
| Eval check for invented product/brand names (phonellm said "SunRaya") | DONE: Property 3 (no product or price outside the catalog) and the live eval |
| Spike: RealtimeKit audio-only room with push-to-talk | DONE: spike 03 PASS (11-05), built in phase 1 |
| Spike: D1 search over 10 items | NOT NEEDED: search runs in code over the catalog in 0.02-0.16 ms (evidence 11-05) |
| Kiro spec for phase 1 (requirements -> design -> tasks) | DONE 2026-11-07 (all tasks closed; see the Phase 1 row) |
| Hooks: typecheck/lint on save, docs-sync reminder | DONE differently: the deploy gate runs the checks before every deploy (D96); no on-save hook |
| AWS cost comparison for voice and hosting | POSTPONED (after phase 1 works) |
| Phase 1 | DONE 2026-11-07: all spec tasks closed, user end-to-end test passed |
| Phase 2 (one gamified 2D store for everyone, D70-D74) | DONE 2026-11-09 (`.kiro/specs/phase2-gamified-2d-store/`) |
| Phase 2 additions: fixed rooms (D90), dashboard (D92), family viewers (D91) | Rooms and dashboard LIVE 2026-11-09 (phase 2 Addendum A); family viewers LATER |
| Phase 3 | DONE 2026-11-24 as 2D add-ons (D97, D98); the optional 3D mode for sighted shoppers is LATER |
| Future: delivery addresses, to check the distance between neighbors and the real cost of a shared delivery (user, 11-07) | LATER |
| Riddles, delivery, employee training, Halloween decor | POSTPONED |

## 7. Verified facts (with sources)

- R3F v9 pairs with React 19 (https://r3f.docs.pmnd.rs/getting-started/introduction).
- `@cloudflare/voice`: STT -> turn handler -> TTS on a Durable Object-backed Agent over WebSocket (https://blog.cloudflare.com/voice-agents/).
- RealtimeKit audio-only participant $0.0005/min; audio/video $0.002/min (ext-docs/cloudflare-docs/.../realtimekit/platform/pricing.mdx). Example: 3 friends x 60 min = $0.09.
- Workers AI Deepgram Flux STT $0.0077/audio min (https://developers.cloudflare.com/workers-ai/models/flux/).
- Kiro Crew apps: separate git repo with `app.json`; can bundle agents, skills, MCP servers, cron, UI pages, backends (https://kiro.dev/docs/crew/apps.md).
- Kiro powers: Agent Plugins format (`plugin.json`, `skills/`, `mcp.json`); Neon power in registry (https://kiro.dev/docs/powers.md).
- USDA FDC CC0 (not used, D8): only a secondary source so far (https://yorkschool.libguides.com/fooddata-central). NOT yet verified on usda.gov.
- CNF is published on open.canada.ca (https://open.canada.ca/data/fr/dataset/089885f9-ed53-44e6-854a-14d21a1ec2e0). Licence page not yet checked.
- CNF data is largely derived from USDA SR up to SR27 (Health Canada CNF FAQ).

## 8. Screen reader findings (blind mode)

Scope (D20): Chrome on macOS with VoiceOver. NVDA notes below are kept for reference only.

- VoiceOver is built into macOS (Command-F5 toggles it); nothing to install. Chrome does not include its own screen reader on Mac: it exposes the page to VoiceOver. ChromeVox is built into ChromeOS only; its old desktop extension is obsolete and delisted (https://issues.chromium.org/issues/566713014).
- VoiceOver single-key Quick Nav (letters jump to headings/links) is toggled with VO-Q (https://support.apple.com/en-la/guide/voiceover/vo27943/mac). If a user has it on, F and J may be captured by VoiceOver. Spike checks both states.
- F and J have raised bumps on US keyboards (home-row markers), so they are easy to find without looking.

- NVDA "browse mode" captures single letters (H = heading, B = button, F = form field) and arrow keys for its own navigation, so a web page does not receive them. Sources: https://sites.google.com/jsd243.org/nvda-info/single-letter-commands, https://kindatechnical.com/web-development/lesson-97-screen-reader-testing-nvda-voiceover-and-aria-roles-in-practice.html
- NVDA switches to "focus mode" automatically on interactive elements (text inputs etc.); in focus mode keys reach the page. Source: https://a11ysupport.io/learn/at/nvda
- In browse mode, NVDA turns Space/Enter key presses into a click, so keydown/keyup "hold" may not fire. Source: StackOverflow 52261977 / 55656095 (community, needs spike).
- I found no browser API that lets a web page pause or mute the user's screen reader. The app can only control what it sends (aria-live) and its own audio. Needs confirmation in the spike.
- Implication: hold-to-talk with a letter or arrow key only works if the talk control puts NVDA in focus mode (e.g. a focused control with an application/interactive role). This is the first blind-mode spike.
