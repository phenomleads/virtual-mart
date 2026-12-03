# How I Built an Accessible, Voice-First Grocery Store With Kiro IDE (and Caught 7 Bugs Unit Tests Missed)

*Written as part of the **Kiroween 2026 Hackathon**  (Frankenstein & Startup category).* #KiroweenHackathon26

Every winter in Ontario, freezing rain and ice turn a simple grocery run into a serious fall hazard for seniors and people with mobility or vision impairments. According to Statistics Canada, **27% of Canadians aged 15+** live with a disability—rising to **40% among seniors aged 65+**.

Online grocery delivery was supposed to fix that. Instead, it leaves the exact people who need it most behind for three reasons:
1. **Steep delivery fees** ($10+ per order) that penalize small households on fixed incomes.
2. **Dense, inaccessible web grids** that exhaust screen-reader users and create real legal exposure under AODA and ADA Title III.
3. **Isolation**—clicking through a checkout alone strips away every human conversation from the errand.

So for **Kiroween 2026** ( #KiroweenHackathon26 ) , I built **Virtual Mart** ([virtual-mart.phenomleads.com](https://virtual-mart.phenomleads.com)): a voice-first, keyboard-first 2D grocery store where blind, low-vision, and sighted shoppers use the **exact same interface**—stitching together a private AI Store Assistant (**Hold `F`**), a live WebRTC neighborhood "Block Party" voice room (**Hold `J`**), strict OS screen-reader orchestration, and zero-cost open government datasets (Health Canada CNF 2015, Statistics Canada 2021 Census, and US Census 2024) on Cloudflare Workers.

Building something with two live voice channels, screen readers, AI tool calls, and stateful edge billing is full of invisible traps. If two voices talk over each other, blind shoppers are locked out. If one timer leaks, cloud bills explode.

Here is how I used **Kiro IDE** as a complete engineering system—Specs, Steering, Custom Powers, Read-Only Agents, Shell Hooks, MCP, and Property-Based Testing—to build it cleanly from scratch.

---

## 1. Spec-Driven Development vs. Vibe Coding

Before writing any production code, I ran three short hardware/API spikes in `.spikes/` using rapid "vibe coding" to test risky assumptions. The contrast between vibe coding and Kiro's Spec-Driven Development was night and day:

- **Vibe-coded `spike02b` (Microphone Capture):** Took **4 separate broken attempts** just to record audio reliably—chasing wrong hypotheses each time (permissions, silent SDK failures, idle timeouts) before observability logs proved Speech-to-Text was dropping the WebSocket exactly 5.0 seconds after `mute()` stopped sending audio frames.
- **Spec-driven Phase 1–3:** Every validated spike finding and Architecture Decision Record (`ADR001`, `ADR002`) was locked into **EARS notation** (`WHEN ... THE <System> SHALL ...`), a formal **Caps Table** for every timer, and required correctness properties *before* writing app code.

I split the project into three focused Kiro specs inside `.kiro/specs/`:
- **Phase 1 (`phase1-core-engine`):** 17 EARS requirements, 34 answered open questions, and the core voice/cart/cost-cap engine.
- **Phase 2 (`phase2-gamified-2d-store` + Addendum A):** Unified 16:9 2D store (narrowing scope by dropping 3D/separate "blind mode" bloat), coupons, checkout, and hourly neighborhood rooms.
- **Phase 3 (`phase3-addons`):** Built-in Ontario/California census hub matching, Public vs. Private room tabs with a pure-SVG 10 km radius map, Light/Dark themes across all screens, 30 products, and a microphone device selector.

### The "Analyze Requirements" Moment
Before coding Phase 1, I ran Kiro's cross-requirement **Analyze Requirements** check. It caught **9 edge-case gaps** hiding *between* individual requirements—flaws no single user story would have surfaced on its own:

- **3-second `"One moment."` cue:** If a voice reply takes longer than 3 seconds, the assistant speaks an interim acknowledgement so blind shoppers never think the app froze.
- **Display-before-speech:** Product cards, coupons, and orange allergy banners must render *before* assistant audio starts.
- **Zero overlapping voices:** The ARIA `StatusAnnouncer` stays completely silent while `F` or `J` is held or the assistant speaks, then emits one concise status line afterward.
- **Atomic 5-seat room lock:** Serializing simultaneous room joins so 8 neighbors clicking **Enter** at the exact same millisecond never exceed 5 seats.
- **Atomic 30-day restore & mid-turn allergy safety:** Restoring cart, allergies, and history as one unit, and keeping old allergy warnings active while an allergy edit awaits `"yes/no"` confirmation.

---

## 2. Modular Steering & Single Source of Truth (`#[[file:...]]`)

Early on, a single monolithic steering file grew noisy—loading backend Durable Object billing rules during CSS edits and UI rules during server work.

I refactored `.kiro/steering/` into **7 focused files across all three Kiro inclusion modes**:
- **`always` (`product.md`, `tech.md`, `structure.md`):** Product naming ("Store assistant", "Block party"), American English, `accuracy > cost > latency`, and single-owner modules (`StatusAnnouncer.tsx`, `push-to-talk.ts`, `speech.ts`, `timers.ts`).
- **`fileMatch` (`accessibility.md`, `cost-rules.md`, `voice.md`):** Automatically load *only* when editing matching UI, server/timer, or assistant files.
- **`manual` (`/rules-check`):** On-demand competition compliance check.

**The strategy that made the biggest difference:** Instead of duplicating rules in multiple places, `accessibility.md`, `cost-rules.md`, and `voice.md` pull rules directly from my custom Kiro Power `SKILL.md` files using Kiro's **`#[[file:...]]`** syntax. Every rule has **one canonical definition**, shared across steering, custom agents, `pnpm run verify`, and pre-deploy gates.

---

## 3. Two Custom In-House Kiro Powers

Rather than installing generic third-party powers, I built two zero-dependency custom Kiro Powers in `.kiro/powers/` using the official Agent Plugins format:

1. **`cost-guard` (`COST-1` to `COST-6`):** Statically bans `setInterval`, recurring or self-rescheduling alarms, raw `setTimeout` outside `timers.ts`, unbounded loops, and any `keepAlive`/`setAlarm` missing a `// cost-cap:` comment. **Caught 16 real cost violations** in spike code before promotion.
2. **`vm-voice-a11y` (`VA-1` to `VA-6`):** Enforces exactly one ARIA live region, one global key listener, one browser speech module, zero positive `tabIndex`, visible `:focus-visible` rings, and calculates WCAG 2.1 relative luminance across **98 Dark & Light mode contrast pairs** in `tokens.css`. **Caught 12 spike violations** and blocked a duplicate live region from entering the Dashboard.

---

## 4. Read-Only Custom Agents & Scoped MCP Servers

Static linters can't catch everything. So I created **three least-privilege, read-only Custom Agents** in `.kiro/agents/` (`fs_write: deny` so they audit honestly instead of silently editing code) and wired them to scoped **MCP servers**:

- **`cost-auditor` + Cloudflare Observability MCP:** Caught **5 subtle runtime billing leaks** that passed static `cost-guard` because the `// cost-cap:` comment existed, *but an early exit path forgot to clear the timer* (like a 150 s call timer orphaned when a socket closed mid-call, or a Block Party join finishing *after* tab hide). Querying live edge telemetry via MCP also exposed two hidden cloud traps: a **15-minute Durable Object "ghost awake" bug** on canceled WebSocket upgrades (fixed with a compatibility flag down to 1.4 s), and muted Block Party rooms billing **2x live transcription minutes** (fixed with a 2-second post-`J` release disconnect).
- **`a11y-reviewer` + Browser DevTools & Playwright MCPs:** Caught **13 real keyboard & focus bugs** on pages where automated `axe-core` reported **0 violations**—including focus dropping to `<body>` after clicking *Back to the store*, *Coupons*, or removing a cart item, and missing Up/Down arrow navigation between cart lines.
- **`rules-auditor`:** Audited the repo, licenses, and submission drafts strictly against quoted hackathon rules.

---

## 5. Zero-Credit Agent Hooks (Backed by 63 Automated Tests)

Every hook in `.kiro/hooks/` is a **deterministic shell script**—zero LLM calls, zero Kiro credits, hard blocks only:

- **`safety-guard` & `write-guard` (`PreToolUse`):** Block file deletions, destructive git commands, secret printing, `.dev.vars` creation (which silently breaks `.env` loading in Wrangler), and hand edits to generated census/type files.
- **`deploy-gate-pre` & `deploy-gate-post`:** Block `wrangler deploy` if `cost-guard`, `vm-voice-a11y`, or TypeScript fails, then verify the live production bundle hash matches `dist/` after deploy.
- **`standing-rules` (`PostCompact`) & `observability-read-only` (`PreToolUse`):** Preserve critical rules across long chat compactions and lock the Observability MCP to read-only queries.

After an early day-1 hook accidentally scanned file contents and blocked normal markdown edits, I wrote a **63-case automated hook test suite (`test-hooks.sh`)**—which caught 4 bypass bugs (like `git push -f` and `../` path traversal) *before* turning the hooks on.

---

## 6. Property-Based Testing (`fast-check`) & The 7-Bug Mutation Study

In our Kiro specs, any invariant where failure would **hurt a shopper (allergies), break trust (unconfirmed cart edits), miscalculate money, leak privacy, or trigger runaway edge costs** became a **required** `fast-check` property test—30 properties across 17 test files running in both Node and the real Cloudflare Workers runtime.

To prove they actually worked, I ran a **controlled mutation study**, injecting 7 realistic bugs one by one into modules that already had hand-written example unit tests:

1. `set quantity` skips the catalog check (`add` still checks it) -> **Example tests: Passed. Property 2: Failed** (`set quantity 1` of `"not-a-product"`).
2. Picking `"option 1"` mutates the cart immediately, skipping `"yes/no"` -> **Example tests: Passed. Property 1: Failed**.
3. Allergy warning names only the *first* matching allergen -> **Example tests: Passed. Property 4: Failed** (after strengthening it to generate multi-allergen items like Honey Almond Granola).
4. Delivery fee split rounds instead of flooring -> **Example tests: Passed (`$10.00 / 3` still worked!). Phase 2 Property 2: Failed** (`$181.10 / 3` no longer summed to total).
5. `TimerRegistry.clearAll()` cancels timers but leaves keys tracked -> **Example tests: Passed. Property 8: Failed**.
6. Mic queue starts calls concurrently instead of serially -> **Example tests: Passed. Property 7: Failed**.
7. Room marks full at `> 5` instead of `>= 5` -> **Room status property: Failed** (admitted a 6th shopper).

**Score: Hand-written unit tests caught 0 of 7. Kiro's spec-driven property tests caught 7 of 7.**

---

## Final Thoughts

Stitching voice AI, WebRTC neighborhood rooms, OS screen readers, and edge billing into one accessible store wasn't solved by prompting harder—it was solved by treating **Kiro IDE** as an end-to-end engineering system. Every spec requirement, steering rule, custom power, read-only agent, shell hook, and property test worked together so Virtual Mart shipped with **0 `axe-core` WCAG 2.2 AA violations**, **0 unconfirmed cart mutations**, and **predictable edge costs**.

You can try the live app at [virtual-mart.phenomleads.com](https://virtual-mart.phenomleads.com) and explore the full `.kiro/` engineering artifacts in the repository.
