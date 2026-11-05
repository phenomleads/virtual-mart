# Project rules (always included)

- Source of truth for competition rules: scratchpad/hard-rules.md. Quote it when making any claim about rules; never paraphrase into new requirements.
- Decisions live in .kiro/prd/prdNN.md. Keep PRDs, ADRs, specs, steering and .kiro/evidence in sync with code in the same step.
- Stack: TypeScript 5.9, React 19, TanStack Router, Hono on Cloudflare Workers, React Three Fiber v9, Neon Postgres. Check npm for the latest released versions before adding a dependency.
- Cloudflare docs: grep ext-src/cloudflare-docs/src/content/docs/ before using any Cloudflare API. Kiro docs: docs/kiro/index.md (fetch the `.md` twin of each page).
- Every asset, dataset and dependency must have a license that allows public open-source redistribution. Record it before use.
- Accessibility is a product requirement, not polish: keyboard-only operation, screen-reader support, colour choices safe for colour-sensitive users.
- Ask the user before any architecture, vendor or scope decision; offer 2-3 options with pros and cons.
