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
| PBT | Properties on cart and store assistant rules | "For any cart and any confirmed add of item X qty n, cart total increases by price(X) x n"; "For any unconfirmed store assistant action, the cart is unchanged"; "For any catalog query, every returned item exists in the catalog" (no invented products) | 1 |
| Hooks | DONE: Stop hook `docs-sync-check` (shell, stateless, no credits unless docs are stale). Later, each agreed with user first: typecheck after agent saves `*.ts(x)`; PostTaskExec runs tests. Lesson recorded: a PreToolUse guard that blocked file edits was removed | `.kiro/hooks/*.json` | 1 |
| Steering | product.md, tech.md, structure.md; fileMatch `accessibility.md` for `*.tsx`; fileMatch `voice.md` for store assistant code; manual `rules-check.md` | `.kiro/steering/` | 1 |
| Custom agents | `a11y-reviewer` (checks WCAG + screen reader rules), `rules-auditor` (checks claims and submission against hard-rules.md), `docs-sync` (updates PRD/ADR/evidence) | `.kiro/agents/` | 1 |
| MCP | Cloudflare docs MCP or local docs grep, Neon MCP via power, browser automation for UI checks | `.kiro/settings/mcp.json` | 1 |
| Powers | Installed: WCAG accessibility power (already in this IDE), Neon power. Candidate: our own "voice-commerce" power | evidence screenshots | 1-2 |
| Memory | Turn on "Use and learn"; record in evidence when a memory saved a correction | evidence log | all |
| Multiple surfaces | IDE for specs/PBT; CLI headless in CI for checks; Web for a background task | write-up compares them | 1-3 |
| Crew app (bonus) | Separate repo: a Crew app that runs a nightly accessibility + store-assistant-accuracy check of Virtual Mart and shows results on a dashboard page | separate GitHub repo | after P3, OPEN |

## Open
- Confirm Cloudflare docs MCP server exists and its license/terms.
- Read Crew app manifest/SDK before committing to the Crew bonus.
