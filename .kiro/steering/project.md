# Project rules (always included)

- Source of truth for competition rules: scratchpad/hard-rules.md. Quote it when making any claim about rules; never paraphrase into new requirements.
- Decisions live in .kiro/prd/prdNN.md. Keep PRDs, ADRs, specs, steering and .kiro/evidence in sync with code in the same step.
- Stack: TypeScript 5.9, React 19, TanStack Router, Hono on Cloudflare Workers, React Three Fiber v9, Neon Postgres. Check npm for the latest released versions before adding a dependency.
- Cloudflare docs: grep ext-docs/cloudflare-docs/src/content/docs/ before using any Cloudflare API. Kiro docs: docs/kiro/index.md (fetch the `.md` twin of each page).
- Spikes live in .spikes/ (gitignored) and are kept, never deleted. Reuse spike code by promoting it into the main app after a review pass (no blind copy-paste); note the origin in .kiro/evidence/. Record every spike result in .kiro/evidence/ and the matching PRD/ADR.
- Shell tooling: Node via mise (`mise exec node@24 -- <cmd>`); package manager pnpm or npm. Load secrets into commands with `set -a; . ./.env.local; set +a`; never print secret values in chat or logs.
- Secrets and config: .env files only (.env, .env.local, .env.<environment>, .env.<environment>.local). Never create .dev.vars: if it exists, Cloudflare ignores all .env files (ext-docs/cloudflare-docs/src/content/partials/workers/secrets-in-dev.mdx). Commit only .env.example.
- Every asset, dataset and dependency must have a license that allows public open-source redistribution. Record it before use.
- Accessibility is a product requirement, not polish: keyboard-only operation, screen-reader support, colour choices safe for colour-sensitive users.
- Ask the user before any architecture, vendor or scope decision; offer 2-3 options with pros and cons.
