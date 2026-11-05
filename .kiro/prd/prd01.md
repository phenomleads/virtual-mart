# PRD 01: Virtual Mart, scope and decisions log

Status: DRAFT (huddle in progress). Last synced: 2026-11-04. Nothing is final until marked CLOSED.

## 1. Problem and audience

- Who: seniors and people with disabilities (sighted and blind/low-vision) in Toronto, Canada.
- Why: freezing rain and snowstorms make in-person trips risky (fall injuries for seniors).
- Why online grocery fails them (user thesis, each point needs a cited source before the pitch):
  1. Price (delivery and service fees).
  2. Accessibility (grocery websites hard to use with screen readers).
  3. No social element.
- Business angle: grocers face accessibility complaints/lawsuits (Ontario AODA, California ADA/Unruh). Needs real cited cases.
- Supporting research: VERSE (Univ. of Waterloo + Microsoft Research, ASSETS 2019) surveyed 53 legally blind people. Voice assistants were convenient but weak at deep content and overviews; screen readers gave fine control but were less convenient. VERSE combined both and helped 12 blind screen reader users. Source: https://www.microsoft.com/en-us/research/uploads/prod/2019/07/VERSE_ASSETS_CAMERA_READY_TAGGED.pdf

## 2. Competition fit (source: scratchpad/hard-rules.md)

- Entry: solo, not a student, no Kiroween 2025 registration. Product name: Virtual Mart (working name).
- Target: Overall top 3 OR one category prize, plus bonuses: Best Demo, Blog, Social Blitz, Kiro Crew App (only if we build a separate Crew app repo). Startup bonus handled by the user, out of scope here.
- Category: Resurrection leaning (OPEN).
- Theme: Stage One says the Project "reasonably fits the theme". Halloween decor is decorative only, added at the end if needed.
- Trademarks: the rules forbid third-party trademarks in the video ("must not include third party trademarks..."). We go further and use fictional house brands in the whole app.

## 3. Phases

| Phase | Scope | Users |
|-------|-------|-------|
| 1 | Core engine. 2D store UI (no 3D). Voice clerk, cart, friends voice room. Any request ("tomato") shows matching items on screen while the clerk speaks a summary: price, unit price, coupon, label warnings | Sighted |
| 2 | Blind mode: same engine, fully hands-free guided voice. Clerk reads, navigates and acts (add/remove cart, read cart, join friends room) with spoken confirmation. Screen reader only needed for setup | Blind / low vision |
| 3 | 3D store: waypoint navigation, shelves, R3F primitives + canvas textures + CC0 meshes. Sighted only; for Design/Innovation points | Sighted |
| Deferred | Riddles/coupons game, delivery and fee splitting, employee training, real checkout, Halloween decor | - |

Core principle (all phases): the voice AI makes decisions and keeps the human in the loop by voice. Example: "Add 2 Sunny Farm tomatoes, $3.49 total? Say yes or no." Nothing changes in the cart without a spoken or keyed confirmation.

## 4. Decisions

| # | Topic | Decision | Status |
|---|-------|----------|--------|
| D1 | Judge access | Shared credentials, independent session per login, rate limiting with Durable Objects | CLOSED |
| D2 | Halloween styling | Decorative only, at the end if needed | CLOSED |
| D3 | Category | Resurrection leaning | OPEN |
| D4 | Platform | Cloudflare (paid) + Neon now. Compare cost with AWS later and switch if cheaper/more accurate. No Cloudflare mention in video/pitch | CLOSED |
| D5 | Stack | TypeScript 5.9, React 19, TanStack Router, Hono on Workers; R3F v9 in phase 3 | CLOSED (versions verified on npm at scaffold) |
| D6 | Voice channels | Push-to-talk, two keys, separate clerk and friends channels, never mixed; clerk serves one shopper only | CLOSED |
| D7 | Push-to-talk keys | Space = clerk, V = friends, only when focus is not in a text field | CLOSED (phase 1) |
| D8 | Catalog data | 10 items. USDA FoodData Central (Foundation Foods / SR Legacy only, not Branded Foods) + Health Canada CNF (OGL-Canada attribution) + fictional house brands + our own prices. No Open Food Facts | CLOSED (license proof pending, see 7) |
| D9 | Search store | Start with D1; move to Neon (pgvector + full-text) if D1 limits hurt | OPEN (spike) |
| D10 | 3D assets (phase 3) | R3F primitives + canvas/SVG textures for packaged goods and price tags; CC0 kits (Kenney, KayKit) for organic meshes and shelf frames; no AI 3D generators | CLOSED |
| D11 | Clerk voice pipeline | Cloudflare first (`@cloudflare/voice`: STT -> LLM -> TTS). AWS (e.g. Nova Sonic) re-evaluated after cost comparison | CLOSED (start), AWS review OPEN |
| D12 | Priorities | Cost and accuracy first, latency second. Built for a competition, not thousands of users | CLOSED |
| D13 | Blind mode goal | Guided voice replaces screen reader for the shopping flow; screen reader used for setup; semantic HTML kept as fallback | CLOSED (design details OPEN, see Q-I) |
| D14 | Video | User narrates; script in prd02-video.md | CLOSED |

## 5. Question log

| Date | Question | Answer |
|------|----------|--------|
| 11-04 | Category? | Resurrection leaning, kept open |
| 11-04 | Bonus eligibility? | Startup yes (user handles), no 2025, solo, not student |
| 11-04 | Judge access? | Shared credentials + rate limiting |
| 11-04 | Clerk vs friends voice? | Separate push-to-talk keys and channels |
| 11-04 | Hero demo? | Problem slides -> sighted demo -> short blind demo -> why Kiro |
| 11-04 | Catalog source? | USDA FDC + CNF + fictional brands, 10 items |
| 11-04 | Search store? | D1 first, Neon if needed |
| 11-04 | 3D assets? | Primitives + canvas textures + CC0 |
| 11-04 | Voice pipeline? | Cloudflare first, AWS later after cost comparison |
| 11-04 | PTT keys? | Space / V |
| 11-04 | ext-src in git? | Already ignored (.gitignore: `ext-src/`) |
| 11-04 | Narrator / name / startup site? | User narrates / Virtual Mart / user handles startup |
| 11-04 | Build order? | Phase 1 no 3D, phase 2 blind, phase 3 3D |

## 6. Checklist

| Item | Status |
|------|--------|
| PRD01, PRD02 (video), steering, evidence log | DONE |
| ADR001 platform | DONE (draft) |
| Read Kiro docs: custom agents, hooks, steering, specs, PBT, Crew app manifest/SDK | TODO |
| License proof: USDA FDC CC0 on an official USDA page; CNF on open.canada.ca under OGL-Canada | TODO |
| Problem statement evidence (StatCan, CNIB, AODA/ADA grocery cases) | TODO |
| Spike: `@cloudflare/voice` clerk with one tool (catalog search) - accuracy, cost, CPU time | TODO |
| Spike: RealtimeKit audio-only room with push-to-talk | TODO |
| Spike: D1 search over 10 items | TODO |
| Kiro spec for phase 1 (requirements -> design -> tasks) | TODO |
| Hooks: typecheck/lint on save, docs-sync reminder | TODO |
| AWS cost comparison for voice and hosting | POSTPONED (after phase 1 works) |
| Phase 2, phase 3 | POSTPONED |
| Riddles, delivery, employee training, Halloween decor | POSTPONED |

## 7. Verified facts (with sources)

- R3F v9 pairs with React 19 (https://r3f.docs.pmnd.rs/getting-started/introduction).
- `@cloudflare/voice`: STT -> turn handler -> TTS on a Durable Object-backed Agent over WebSocket (https://blog.cloudflare.com/voice-agents/).
- RealtimeKit audio-only participant $0.0005/min; audio/video $0.002/min (ext-src/cloudflare-docs/.../realtimekit/platform/pricing.mdx). Example: 3 friends x 60 min = $0.09.
- Workers AI Deepgram Flux STT $0.0077/audio min (https://developers.cloudflare.com/workers-ai/models/flux/).
- Kiro Crew apps: separate git repo with `app.json`; can bundle agents, skills, MCP servers, cron, UI pages, backends (https://kiro.dev/docs/crew/apps.md).
- Kiro powers: Agent Plugins format (`plugin.json`, `skills/`, `mcp.json`); Neon power in registry (https://kiro.dev/docs/powers.md).
- USDA FDC CC0: only a secondary source so far (https://yorkschool.libguides.com/fooddata-central). NOT yet verified on usda.gov.
- CNF is published on open.canada.ca (https://open.canada.ca/data/fr/dataset/089885f9-ed53-44e6-854a-14d21a1ec2e0). Licence page not yet checked.
- CNF data is largely derived from USDA SR up to SR27 (Health Canada CNF FAQ).
