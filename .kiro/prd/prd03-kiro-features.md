# PRD 03: How we use Kiro (plan + evidence targets)

Status: DRAFT 2026-11-04. Each row must end with proof in .kiro/evidence/README.md (file, commit, or screenshot).
Rules source: "Provide a write up on how Kiro was used" list in scratchpad/hard-rules.md, and the Technological Implementation criterion ("Was a variety of Kiro tools used impactfully? ... Was there experimentation?").

## Facts from Kiro docs that shape the plan

| Fact | Source | Effect on plan |
|------|--------|----------------|
| Specs create requirements.md, design.md, tasks.md in .kiro/specs/<name>/; tasks run in parallel waves by dependency | https://kiro.dev/docs/specs.md | One spec per phase; write tasks with clear dependencies |
| Property-based testing is IDE-only; Kiro extracts properties from EARS requirements | https://kiro.dev/docs/specs/correctness.md | Write requirements in EARS form; run PBT in the IDE |
| File Create/Save/Delete hooks fire only on agent changes, not manual edits | https://kiro.dev/docs/hooks/types.md | Typecheck-on-save hook covers agent edits; still need CI for our own edits |
| Hooks: PreToolUse can block (exit 2); Stop hook can make the agent keep working; PostTaskExec after spec tasks | https://kiro.dev/docs/hooks/types.md | Use for guardrails, docs sync and tests after tasks |
| Custom agents live in .kiro/agents/*.md or .json; steering is NOT auto-included, must be added via `resources` | https://kiro.dev/docs/custom-agents/creating.md | Every custom agent lists `file://.kiro/steering/**/*.md` |
| Steering foundation files: product.md, tech.md, structure.md; modes always / fileMatch / manual / auto | https://kiro.dev/docs/steering.md | Split project.md into those three plus fileMatch files |
| Memory is stored locally per user, not in the repo | https://kiro.dev/docs/memory.md | Judges cannot see memories; copy what memory helped with into .kiro/evidence |
| Powers use the Agent Plugins format; Neon power exists in the registry | https://kiro.dev/docs/powers.md | Install Neon power; consider our own power (see below) |
| Crew apps are separate git repos with app.json; can bundle agents, skills, MCP servers, cron jobs, UI pages | https://kiro.dev/docs/crew/apps.md | Optional separate repo for the Crew App bonus |

## Planned usage (examples to show judges)

| Kiro feature | What we will do | Example | Phase |
|--------------|-----------------|---------|-------|
| PBT (from spike 02a) | Property on applyConfirmation / handlePending (ADR002): for any state and any utterance, the cart changes only if a change is pending and the utterance is a yes | spec task in phase 1 | 1 |
| Specs | One feature spec per phase, requirements-first, EARS wording | `.kiro/specs/phase1-core-engine/` | 1, 2, 3 |
| PBT | All 9 design properties required, not optional (K5). Properties on cart and store assistant rules | "For any cart and any confirmed add of item X qty n, cart total increases by price(X) x n"; "For any unconfirmed store assistant action, the cart is unchanged"; "For any catalog query, every returned item exists in the catalog" (no invented products) | 1 |
| Hooks | DONE 2026-11-06 (all shell, no credits): Stop `docs-sync-check`; PreToolUse `shell-guard` (blocks deletes, destructive git, `git add -A`, staging .spikes, /tmp; asks before commit and remote deploys); PreToolUse `write-guard` (path only: blocks .dev.vars, .git/, outside project, deletes; asks for .env files); SessionStart `session-start` (branch, next task, days left); PostTaskExec `post-task-verify` (runs `pnpm run verify`). Guards tested against 24 shell commands and 12 paths before enabling. Not built: fix-until-green Stop hook (exit 1 loops). Lesson: a PreToolUse guard that scanned file contents blocked edits and was removed | `.kiro/hooks/*.json`, `.kiro/hooks/scripts/` | 1 |
| Steering | DONE 2026-11-06: always `product.md`, `tech.md`, `structure.md`; fileMatch `accessibility.md` (UI files), `cost-rules.md` (server, timer, call code), `voice.md` (store assistant code); manual `/rules-check` (includes hard-rules.md). fileMatch files point at power skills with `#[[file:]]` so each rule lives in one place | `.kiro/steering/` | 1 |
| Custom agents | DONE 2026-11-06: `a11y-reviewer`, `cost-auditor`; read-only (fs_write denied, shell allow-listed to their check scripts), each loads its power skill. Picked by the user from the agent picker | `.kiro/agents/` | 1 |
| MCP | DONE 2026-11-07: Chrome DevTools MCP (chrome-devtools-mcp 1.12.0) in the workspace `.kiro/settings/mcp.json`, used from Kiro chat: Lighthouse accessibility 100 on login and setup, keyboard-only sign-in and setup, accessibility tree and console read (evidence README). Also Playwright MCP (@playwright/mcp 0.0.84, from Kiro's MCP directory, which also lists Chrome DevTools MCP) defined inside the `a11y-reviewer` agent as server `browser` (installed Chrome, headless, fake microphone; code-running tools excluded). Smoke test read the live login page's accessibility tree (task 8.7, D60). Post-deploy duration (task 11.2) uses scripts/do-duration.mjs against the GraphQL analytics API instead of a Cloudflare MCP (no extra server or token scope needed). No Neon | `.kiro/agents/a11y-reviewer.md`, `.kiro/agents/playwright-mcp.config.json` | 1 |
| Powers | DONE 2026-11-06, our own only (no third-party powers, user decision): `cost-guard` (skills cost-check with script COST-1..6, post-deploy-check) and `vm-voice-a11y` (skill voice-a11y-review with script VA-1..6, contrast pairs from tokens.css). Both scripts run in `pnpm run verify` and were tested on bad/good fixtures and on spike code (spikes: 16 and 12 findings, for example setInterval in keepalive.ts) | `.kiro/powers/` | 1 |
| Memory | Turn on "Use and learn"; record in evidence when a memory saved a correction | evidence log | all |
| Multiple surfaces | IDE for specs/PBT; CLI headless in CI for checks; Web for a background task | write-up compares them | 1-3 |
| Crew app (bonus) | Separate repo: a Crew app that runs a nightly accessibility + store-assistant-accuracy check of Virtual Mart and shows results on a dashboard page | separate GitHub repo | after P3, OPEN |

## Update 2026-11-06

- User decision: no third-party powers; we build our own inside `.kiro/powers/` (plugin.json + skills with exact rules, severity and fix text + report schema + script). This replaces the "Install Neon power" line above.
- Full proposal with multiple uses per feature, doc sources and credit cost: .kiro/evidence/research/r02-kiro-features-plan.md. Decisions K1-K7 accepted by the user 2026-11-06 (agents a11y-reviewer + cost-auditor; hooks shell guard, write guard, SessionStart, PostTaskExec; powers vm-voice-a11y + cost-guard; all 9 properties required; Analyze Requirements; vendor-neutral names).
- Correction: custom agents now inherit steering by default (configuration-reference.md). The "Custom agents live in..." fact above is outdated.

## Open
- Confirm Cloudflare docs MCP server exists and its license/terms.
- Read Crew app manifest/SDK before committing to the Crew bonus.
