# Tech (always included)

- Stack and pinned versions: ADR001 "Tech stack" table (.kiro/adr/adr001-platform.md). TypeScript 5.9, React 19, TanStack Router, Hono on Cloudflare Workers, Agents SDK (`agents/voice`), Vite with @cloudflare/vite-plugin, React Three Fiber v9 (phase 3). Check npm for the latest released version and licence before adding a dependency; pin exact versions.
- Tests: Vitest with two projects (vitest.config.ts): `unit` (Node, pure logic, fast-check properties) and `worker` (@cloudflare/vitest-plugin; never the deprecated vitest-pool-workers). Lint: oxlint (`.oxlintrc.json`, all jsx-a11y rules). One command for everything: `pnpm run verify`.
- Cloudflare docs: grep ext-docs/cloudflare-docs/src/content/docs/ before using any Cloudflare API. Kiro docs: docs/kiro/index.md (fetch the `.md` twin of each page).
- Shell tooling: Node via mise (`mise exec node@24 -- <cmd>`); package manager pnpm. Load secrets into commands with `set -a; . ./.env.local; set +a`; never print secret values in chat or logs.
- Secrets and config: .env files only (.env, .env.local, .env.<environment>, .env.<environment>.local). Never create .dev.vars: if it exists, Cloudflare ignores all .env files (ext-docs/cloudflare-docs/src/content/partials/workers/secrets-in-dev.mdx). Commit only .env.example. Worker secrets are allow-listed in wrangler.jsonc `secrets.required`; production secrets live in Secrets Store.
- Every asset, dataset and dependency must have a licence that allows public open-source redistribution. Record it before use.
- Spikes live in .spikes/ (gitignored) and are kept, never deleted. Reuse spike code by promoting it into the main app after a review pass (no blind copy-paste); note the origin in .kiro/evidence/. Record every spike result in .kiro/evidence/ and the matching PRD/ADR.
- Cost rules for server code: .kiro/steering/cost-rules.md (loaded for server files) and the cost-guard power.
