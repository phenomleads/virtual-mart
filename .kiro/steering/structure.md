# Structure (always included)

```
src/shared/      pure logic, no runtime or DOM APIs (cart reducer, speech rewriter, allergy matcher). Tests next to the file: *.test.ts
src/server/      Worker: index.ts (Hono app, exports), shopper-agent.ts, registry.ts
src/client/      React app: main.tsx, routes/ (TanStack file routes), styles/tokens.css (only file with colours)
test/worker/     integration tests that run inside the Workers runtime
migrations/      D1 SQL migrations
.kiro/powers/    our own powers (cost-guard, vm-voice-a11y run by `pnpm run verify`; hackathon-rules run before submission)
.kiro/agents/    custom agents (a11y-reviewer, cost-auditor, rules-auditor), read-only reviewers, each loading its power's skill
.kiro/hooks/     shell-only hooks (no credits); scripts in hooks/scripts/
```

- Generated files, committed, never edited by hand: `worker-configuration.d.ts` (`pnpm run types` after changing wrangler.jsonc), `src/client/routeTree.gen.ts` (TanStack router plugin).
- One owner per concern (vm-voice-a11y rules VA-1 to VA-3): live regions only in `StatusAnnouncer.tsx`, global key listeners only in `push-to-talk.ts`, speech only in `speech.ts`, timers only in `timers.ts` (cost rule COST-3).
- File names kebab-case for modules, PascalCase for React components. Named exports; default export only where a tool requires it (Worker entry, vite/vitest config).
- No route under /agents/* or /api/* (except /api/health) without the login check.
