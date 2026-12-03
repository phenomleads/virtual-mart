# Virtual Mart

**Virtual Mart** is a voice-first, keyboard-first, accessible 2D grocery store built for seniors and shoppers with disabilities (blind, low-vision, and sighted) across Ontario and California. It combines a confirmation-locked AI store assistant, live WebRTC neighborhood "Block Party" voice rooms with shared delivery fee splitting, OS screen-reader orchestration, and open government nutrition and census datasets in a single Cloudflare Workers deployment.

- **Live Application:** https://virtual-mart.phenomleads.com
- **License:** MIT (`LICENSE`)

> **Works only in desktop Google Chrome (macOS or Windows).** Other browsers are not supported. Screen readers: VoiceOver on macOS, NVDA on Windows.

**Open datasets used:**
- **Canadian Nutrient File 2015** (Health Canada, Open Government Licence - Canada): nutrition facts for every product.
- **2021 Census Forward Sortation Area boundary file** (Statistics Canada, Open Government Licence - Canada): centers of 520 Ontario postal areas, for rooms and the 10 km map.
- **2024 Gazetteer, ZIP Code Tabulation Areas** (US Census Bureau, public domain): centers of 1,802 California ZIP areas.

---

## Key Features

- **Dual Tactile Push-to-Talk Voice Channels (`F` & `J` + Toggle Buttons):**
  - **Hold `F` — Store Assistant:** Private streaming voice pipeline (`Deepgram Flux` STT -> Workers AI instruction LLM -> `Speech_Rewriter` -> `Deepgram Aura-1` TTS) on a per-user `ShopperAgent` Durable Object. Supports natural senior thinking pauses (releasing `F` ends the utterance), nutrition Q&A, coupon discovery, allergy management, and voice theme switching.
  - **Human-in-the-Loop Safety (`ADR002`):** The LLM holds read and proposal tools only; deterministic TypeScript writes confirmation prompts, warns about matching saved allergens first, and mutates the cart solely inside `Cart_Reducer` after explicit confirmation.
  - **Hold `J` — Block Party Voice Room:** Audio-only WebRTC neighborhood room (`@cloudflare/realtimekit` + `rtk-participants-audio`) with live transcription (`Deepgram Nova-3`), acoustic isolation (room audio plays only while `J` is active), and a server-reconciled room transcript.
- **Unified Toronto & San Francisco Neighborhood Rooms:**
  - On-demand **Public** rooms (6 Toronto FSAs, 5 San Francisco ZIP codes) protected by a server-side **10 km Haversine overlap guard** that suggests nearby open rooms, plus **Private** invite-only rooms (up to 5 seats) with a zero-network pure-SVG **10 km `RadiusMap`**.
  - At the end of a room's 1-hour batch window, the `$10.00` delivery fee splits to the exact cent across checked-out neighbors.
- **Screen-Reader & Low-Vision Accessibility:**
  - Single 16:9 scaled `Stage` (`1920x1080`) preserving live DOM text, keyboard order, and persistent high-contrast scrollbars.
  - Single `StatusAnnouncer` live region (`VA-1`), silent during active holds and assistant speech, with OS-screen-reader-only Dashboard announcements so browser speech never collides with macOS VoiceOver or Windows NVDA.
  - **Dark & Light Mode** on every screen (Login, Setup, Dashboard, Store, Checkout) with **98 WCAG-checked contrast pairs** (`tokens.css`).
  - Permission-driven 2-step microphone Setup with 6 custom troubleshooting SVGs (`public/setup/*.svg`) and a microphone device selector.
- **30-Product Open-Data Catalog:**
  - 30 fictional-brand products (`public/products/*.jpg` generated via `FLUX.1 schnell` on Workers AI), 12 automatic coupons, 9 categories, per-100 g nutrition from Health Canada's **Canadian Nutrient File 2015**, and all **12 Health Canada priority allergens**.

---

## Tech Stack

- **Frontend:** TypeScript 5.9, React 19, TanStack Router, Vite 8 (`@cloudflare/vite-plugin`), Web Audio `AudioWorklet`
- **Backend & Edge State:** Hono on Cloudflare Workers, Cloudflare Durable Objects (`ShopperAgent` per user with SQLite; `Registry` singleton), Cloudflare D1, Cloudflare Secrets Store
- **Voice & AI:** Cloudflare Agents SDK (`agents/voice`), Cloudflare Workers AI (`Deepgram Flux`, 26B primary + `glm-4.7-flash` fallback with reasoning disabled, `Deepgram Aura-1`, `FLUX.1 schnell`), Cloudflare RealtimeKit (`@cloudflare/realtimekit`)
- **Quality & Verification:** Vitest 5 (`unit` Node project + `worker` runtime project via `@cloudflare/vitest-plugin`), `fast-check` (30 property-based tests), `oxlint` (all `jsx-a11y` rules), `playwright-core` + `@axe-core/playwright`, and custom Kiro Powers (`cost-guard`, `vm-voice-a11y`)

---

## Repository Layout

```text
src/shared/      Pure domain logic (cart reducer, pricing, rooms, geo, area lookup, speech rewriter, timers)
src/server/      Hono Worker routes, ShopperAgent DO, Registry DO, voice assistant pipeline, RealtimeKit auth
src/client/      React 19 routes (/login, /dashboard, /setup, /), Stage, audio worklet, tokens.css
test/worker/     Integration and property tests running inside the Cloudflare Workers runtime
migrations/      Cloudflare D1 SQL schema, catalog, CNF nutrition, coupons, and product image mappings (0001-0006)
scripts/         Geo/CNF builders, FLUX product art generator, user admin tool, and E2E verification scripts
.kiro/           Kiro IDE specs, steering docs, custom powers, read-only custom agents, shell hooks, MCP configs, and evidence log
```

---

## Built With Kiro IDE (`/.kiro/`)

- **Specs (`.kiro/specs/`):** Three phased EARS requirement/design/task specs (`phase1-core-engine`, `phase2-gamified-2d-store`, `phase3-addons`).
- **Steering (`.kiro/steering/`):** Modular `always` (`product.md`, `tech.md`, `structure.md`), `fileMatch` (`accessibility.md`, `cost-rules.md`, `voice.md`), and `manual` (`rules-check.md`) steering docs linked via `#[[file:...]]` to a single source of truth.
- **Custom Powers (`.kiro/powers/`):** In-house `cost-guard` (`COST-1..6` + `post-deploy-check`) and `vm-voice-a11y` (`VA-1..6` + WCAG luminance checker across 98 token pairs).
- **Custom Agents (`.kiro/agents/`):** Least-privilege read-only `cost-auditor`, `a11y-reviewer`, and `rules-auditor`.
- **Agent Hooks (`.kiro/hooks/`):** Zero-credit shell guardrails (`safety-guard`, `write-guard`, `deploy-gate-pre`, `deploy-gate-post`, `standing-rules`, `observability-read-only`) verified by 63 test cases in `.kiro/hooks/scripts/test-hooks.sh`.
- **Evidence & ADRs (`.kiro/evidence/`, `.kiro/adr/`, `.kiro/prd/`):** Architectural decision records (`ADR001`, `ADR002`), spikes, cost research, and engineering log.

---

## Local Setup & Running the Project

### Prerequisites
- **Node.js 24+** (e.g., via `mise`) and **pnpm 11+**
- A **Cloudflare account** (Workers Paid plan for Durable Objects, D1, Workers AI, RealtimeKit, and Secrets Store)

### 1. Install Dependencies
```bash
pnpm install
```

### 2. Configure Environment & Secrets
Copy `.env.example` to `.env.local` (never create `.dev.vars`, which causes Wrangler to ignore `.env*` files) and fill in your Cloudflare account ID, API token, and Secrets Store ID:

```bash
cp .env.example .env.local
```

Seed local Secrets Store values (`VM_SITE_PASSWORD`, `VM_SESSION_KEY`, `VM_RTK_API_TOKEN`, `VM_ADMIN_TOKEN`) and apply all D1 migrations (`0001`–`0006`) locally:

```bash
pnpm run secrets:local
pnpm run db:local
```

### 3. Start Local Development Server
```bash
SECRETS_STORE_ID=<your-secrets-store-id> pnpm run dev
```

---

## Verification, Testing & Deployment

Run the full verification pipeline (TypeScript across all 4 tsconfigs, `oxlint --deny-warnings`, `cost-guard` power script, `vm-voice-a11y` power script, and all unit + Worker runtime tests):

```bash
pnpm run verify
```

Run individual test suites:

```bash
# Pure unit + fast-check property tests (Node)
pnpm exec vitest --run --project unit

# Cloudflare Workers runtime integration & property tests (offline, remoteBindings: false)
pnpm exec vitest --run --project worker

# Kiro shell hook guard tests (63 cases)
bash .kiro/hooks/scripts/test-hooks.sh
```

Build and deploy to Cloudflare Workers:

```bash
SECRETS_STORE_ID=<your-secrets-store-id> pnpm run build
pnpm exec wrangler d1 migrations apply virtual-mart --remote
pnpm exec wrangler deploy
```

---

## Data Sources & Attributions

- **Nutrition Data:** Health Canada, *Canadian Nutrient File (CNF), 2015* — licensed under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada).
- **Ontario Postal Centroids:** Statistics Canada, *2021 Census Forward Sortation Area (FSA) Cartographic Boundary File* — licensed under the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada).
- **California ZIP Centroids:** U.S. Census Bureau, *2024 ZIP Code Tabulation Areas (ZCTA) Gazetteer File* — U.S. Federal Government Public Domain (17 U.S.C. § 105).
- **Product Imagery:** Generated with `@cf/black-forest-labs/flux-1-schnell` (Apache-2.0); prompts and timestamps recorded in `public/products/manifest.json`. All brand names and prices in Virtual Mart are fictional.
