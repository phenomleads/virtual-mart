# Implementation Plan

- [x] 0. Kiro setup before coding (r02 decisions K1-K7): hooks, powers, custom agents, steering split
  - _Requirements: .kiro/evidence/research/r02-kiro-features-plan.md_
- [x] 0.1 Run "Analyze Requirements" on this spec (IDE button, started by the user); record findings in .kiro/evidence
  - _Requirements: K6_

- [x] 1. Scaffold the app
  - [x] 1.1 Create the Worker + React project (Vite, @cloudflare/vite-plugin, Hono, React 19, TanStack Router, TypeScript 5.9.3, strict mode); check latest versions on npm first
    - _Requirements: D5, ADR001 Tech stack_
  - [x] 1.2 Add wrangler.jsonc bindings: AI, D1, ShopperAgent and Registry Durable Objects (SQLite), static assets, secrets allow-list; add .env.example. Secrets Store binding moved to 5.2 (needs the store id; the API token cannot list stores)
    - _Requirements: 1.7_
  - [x] 1.3 Add Vitest (unit + worker projects, @cloudflare/vitest-plugin) and fast-check; oxlint; `pnpm run verify`; PostTaskExec hook runs verify after each task
    - _Requirements: Testing Strategy_

- [x] 2. Pure logic (no network), promoted from spike code after review
  - [x] 2.1 Cart_Reducer: add, remove, set quantity; whole cents; merge same product; 1-20 per line
    - _Requirements: 8.10, 8.11, 8.12, 14 (Q14), Q22_
  - [x] 2.2 Property tests: Property 1 (cart changes only after a yes) and Property 2 (cart invariant)
    - _Requirements: 8.11, 8.12_
  - [x] 2.3 Speech_Rewriter: money in words, "per pound", litres, grams
    - _Requirements: 7.7, 7.8_
  - [x] 2.4 Property test: Property 5 (rewriter stable)
    - _Requirements: 7.9_
  - [x] 2.5 Key state machine: 250 ms hold, first key wins, ignore modifiers, F interrupts reply
    - _Requirements: 5.1-5.13_
  - [x] 2.6 Property test: Property 6 (F and J never both active)
    - _Requirements: 5.10_

  - [x] 2.7 Timer registry: one-shot timers only, every id tracked, clearAll on end
    - _Requirements: 15.1, 15.2_
  - [x] 2.8 Property test: Property 8 (no leaked timers)
    - _Requirements: 15.3_
  - [x] 2.9 Mic call queue for the chat room (one call at a time, target the current J state)
    - _Requirements: 10.7_
  - [x] 2.10 Property test: Property 7 (mic matches J)
    - _Requirements: 10.8_
  - [x] 2.11 Allergy matcher: product allergens vs saved allergies, warning text
    - _Requirements: 17.3_
  - [x] 2.12 Property test: Property 4 (warning before question)
    - _Requirements: 17.4_

- [x] 3. Checkpoint: all pure-logic tests pass; ask the user if questions arise

- [x] 4. Catalog in D1
  - [x] 4.1 Choose 10 products covering dairy, gluten, peanut, tree nuts, egg, soy; take nutrition from the Canadian Nutrient File; record each CNF food code and the licence DONE 2026-11-07: CNF 2015 FoodIDs and nutrition per 100 g (migration 0002); oat beverage replaced by rice beverage (no CNF entry).
    - _Requirements: 9.1, 9.2, 9.9, Q13_
  - [x] 4.2 D1 schema migration and seed; GET /api/catalog; search function (keyword match, swappable later)
    - _Requirements: 9.4, 9.6, Q9_
  - [x] 4.3 Attribution line on the store page (OGL-Canada)
    - _Requirements: 9.3_

- [x] 5. Login and Registry
  - [x] 5.1 Registry Durable Object: usernames (max 15 since 11-07, D66), tabs (2 per username, 20 total), failed logins per IP (10 in 15 min) DONE 2026-11-07: tab limits enforced before connect and at the socket upgrade.
    - _Requirements: 1.2, 1.6, 1.9_
  - [x] 5.2 POST /api/login and /api/logout; signed 30-day cookie (HMAC key from Secrets Store); username rule (7+ letters or digits). First add the Secrets Store binding. The store id must never be written in the repo (user, 2026-11-06): read it from `.env.local` and add the binding in vite.config.ts through the Vite plugin's `config` option (programmatic configuration, ext-docs .../vite-plugin/reference/api.mdx). The API token needs "Account Secrets Store Edit" first (access-control.mdx: Edit is required to bind). Test-only secret in vitest.config.ts
    - _Requirements: 1.1, 1.3, 1.7, Q15_
  - [x] 5.3 Property test: Property 9 (sessions isolated)
    - _Requirements: 1.5_

- [x] 6. ShopperAgent Durable Object (from spike 02b server.ts, after review)
  - [x] 6.1 withVoice agent per username; SQLite tables (cart_line, allergy, profile, pending, usage); 30-day cleanup on wake
    - _Requirements: 1.4, 1.8, Q15_
  - [x] 6.2 Request_Collector (collect while F held, flush 1.5 s after release); flux mode kept behind a flag
    - _Requirements: 6.4-6.9_
  - [x] 6.3 Turn_Handler: code turns (cart read-out), gemma with reasoning off, one glm fallback, apology when both fail, "Let me check."
    - _Requirements: 7.1-7.6, 8.13, Q28_
  - [x] 6.4 Tools: search_catalog, read_cart, propose_cart_change, propose_choice; ambiguity guard; empty-reply guard; never more than 3 products spoken, then ask to hear more
    - _Requirements: 8.1-8.3, 9.5, 9.7, 9.8, Q24_
  - [x] 6.5 Property test: Property 3 (no invented products) over mocked model outputs
    - _Requirements: 9.7_

  - [x] 6.6 Confirmation: model classifies the answer (yes, no, option N, unclear); code applies via Cart_Reducer; cancel after 2 unclear; yes after a product list becomes options
    - _Requirements: 8.4-8.9, D49_
  - [x] 6.7 Allergy profile: ask on first contact, save after yes, warn before any question, allow changes
    - _Requirements: 17.1-17.5_
  - [x] 6.8 Speech_Rewriter wired into beforeSynthesize; turnmetrics sent to the page
    - _Requirements: 7.7, 7.11_
  - [x] 6.9 Server caps: 150 s per call (forceEndCall), 1 hour per connection; turn counter per hour; all timers cleared on end
    - _Requirements: 13.6, 13.7, 15.2-15.5, 1.6_
  - [x] 6.10 Extend the spike 02 model eval with allergy and confirmation cases; target 30/30 before deploy
    - _Requirements: D12, D16_

- [x] 7. Checkpoint: ShopperAgent tests and eval pass; ask the user if questions arise

- [x] 8. Browser: login, setup and store page
  - [x] 8.1 Login page (site password, username rule, plain errors)
    - _Requirements: 1.1, 1.2, 1.9, 12.1_
  - [x] 8.2 SetupPage from spike 02b: three checks, five failure causes with macOS and Windows fix steps, drawings, Enter to retry, 10 s speaker timeout CHANGED 2026-11-06 (user): two steps only, shopper-controlled Start/Stop recording with playback; no speaker step; pass kept in memory only.
    - _Requirements: 2.1-2.7, 3.1-3.7, Q17, Q18_
  - [x] 8.3 Store page gate: back to setup when no pass, permission lost or mic fails
    - _Requirements: 4.1-4.3_
  - [x] 8.4 PushToTalkController + PushToTalkInput (silence frames); spoken cues "store assistant enabled" and "chat room enabled"
    - _Requirements: 5.1-5.13, 6.1-6.3, 6.7, 6.8_
  - [x] 8.5 Browser caps: hold 30 s, 15 s after release, 20 s after reply, 120 s per call, close on hidden or sleep
    - _Requirements: 13.1-13.5, 15.5, D47_

  - [x] 8.6 Product display, cart list (arrow keys), PipelineDisplay (stage not announced), error table wording, one status line after each turn
    - _Requirements: 8.14, 9.4, 11.1-11.6, 12.2-12.7, Q25_
  - [x] 8.7 Spike (K4): browser automation drives Chrome on the store page: hold F, fake mic, read the accessibility tree and console. Record PASS/FAIL in .kiro/evidence; if PASS, enable it for the a11y-reviewer agent. DONE 2026-11-07 with Playwright instead of chrome-devtools-mcp (D60): scripts/e2e/store-browser.mjs PASS; @playwright/mcp added to a11y-reviewer
    - _Requirements: 12.1, 5.1_

- [x] 9. Chat room (from spike 03, after review)
  - [x] 9.1 Create the voice preset vm_voice_chat and the one default meeting; store the meeting id in config
    - _Requirements: 10.2, 10.11_
  - [x] 9.2 POST /api/room/token: mint join token; refuse when 10 are in the room; count joins per hour
    - _Requirements: 10.3, 10.12, 1.6_
  - [x] 9.3 Confirm in RealtimeKit docs: remove-participant API and token expiry; then add the 20-minute server cap (one one-shot timer)
    - _Requirements: 14.5, Q5_
  - [x] 9.4 RoomController: Core SDK + rtk-participants-audio only; hear only while J held; queued mic calls; browser caps (10 min idle, 20 min max, leave on close)
    - _Requirements: 10.1, 10.4-10.8, 14.1-14.4, 14.6_

  - [x] 9.5 Room transcript: DONE 2026-11-07. Room cost measured from the user's two-laptop test: 10.5 participant minutes, about $0.005; transcription is billed through Workers AI and is not split out (noted in evidence). enable transcription, show the chat log (joins and leaves as text only), delete after 1 day; measure cost with mics off PARTIAL: live transcript lines and joins/leaves shown in the chat log (kept only in the page, never stored by us); cost with mics off not measured yet.
    - _Requirements: 10.9, 10.10, 15.7, Q6_

- [x] 10. Guided tour (very simple, live). DROPPED 2026-11-07 (user, D61); not built
  - [x] 10.1 DROPPED. Part A: store assistant (ask for tomatoes, change a cart item); Part B: chat room (talk, invite others to the default room); Enter next, Escape skip, Replay button
    - _Requirements: 16.1-16.8, Q32-Q34_

- [x] 11. Deploy and verify costs
  - [x] 11.1 Deploy; put secrets in Secrets Store; run the synthetic-speech end-to-end test
    - _Requirements: 1.7, 6.5_
  - [x] 11.2 Leave one store tab idle for 1 hour; read Durable Object duration from analytics; record in .kiro/evidence. DONE 2026-11-07: 65 min idle socket used 3.6 s active (0.46 GB-s). A cancelled socket upgrade kept another object awake 15 min; fixed with D59 and re-tested. Real Chrome 65 min run: scripts/e2e/idle-chrome.mjs
    - _Requirements: 15.5, D37, Q7_
  - [x] 11.4 Idle tabs: browser pause after 30 min without input, server backstop alarms (D62); private site (D63)
    - _Requirements: 15.5, 15.9_
  - [x] 11.3 User tests Chrome on Windows and VoiceOver on macOS, using e2e-checklist.md (blocks A-G). DONE 2026-11-07: user reports everything works, after the VoiceOver fix (D68)
    - _Requirements: 5.11, 12.1, Q30_

- [x] 12. Final checkpoint: update PRD01, ADRs and .kiro/evidence; ask the user to review. DONE 2026-11-07
