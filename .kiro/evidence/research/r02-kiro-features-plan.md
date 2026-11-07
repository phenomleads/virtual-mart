# R02: Kiro features plan (research, before phase 1 coding)

Status: DECIDED 2026-11-06 (K1-K7 below). Built the same day: A1, A2, H2-H5, T2-T5, W1, W2, P1 (tasks updated). Still to do: S2 (Analyze Requirements), P2, P3, S3-S5. M2 done 2026-11-07 with Playwright MCP instead of chrome-devtools-mcp (task 8.7, PRD01 D60); M3 done with a script instead of an MCP (task 11.2).
Plan owner doc: .kiro/prd/prd03-kiro-features.md. Usage log with proof: .kiro/evidence/README.md.

## Why this matters (rules, quoted from scratchpad/hard-rules.md)

- Line 110: "Provide a write up on how Kiro was used. Judges must understand how effectively you used Kiro to develop your project. Show us your next-level understanding of Kiro features"
- Lines 112-118 ask about: custom agents, agent hooks, spec-driven development, steering docs, MCP, property-based testing, Kiro powers.
- Line 178 (Technological Implementation, 20%): "Was a variety of Kiro tools used impactfully? Does the project show a deep understanding of Kiro features? Was there experimentation?"
- Line 102: "Your repo must contain the /.kiro directory at the root of the project to show usage of Kiro such as specs, hooks, and steering."
- Line 60: "a one-time allotment of 4,000 Kiro credits". So every plan item says whether it spends credits.

## User constraints for this plan

- No third-party powers. Build our own if needed; they live inside `.kiro/powers/` (user, 2026-11-06).
- Power pattern: plugin.json + skills/<name>/SKILL.md + references/report-schema.json. Each rule states the exact check, severity and canonical fix text; a machine-readable report schema; a reference script with exit codes.
- No subagents in this chat. Custom agents are picked by the user from the agent picker in their own session, so they do not break this rule.
- Hooks: cheapest option, shell commands only, designed with the user first.

## Facts from Kiro docs (fetched 2026-11-06, `.md` twins)

| Fact | Source |
|------|--------|
| Shell command hooks do not use credits; agent prompt hooks start a new agent loop and do | https://kiro.dev/docs/hooks/actions.md |
| PreToolUse exit 2 blocks the tool; matcher can be a category (`shell`, `write`) or anchored regex | https://kiro.dev/docs/hooks/types.md |
| Stop hook exit 1 starts another agent turn (loop risk, needs a cap) | https://kiro.dev/docs/hooks/types.md |
| File Save/Create/Delete hooks fire only on agent edits, not manual edits | https://kiro.dev/docs/hooks/types.md |
| For triggers other than SessionStart/UserPromptSubmit, exit-0 stdout is ignored; failures only warn | https://kiro.dev/docs/hooks/actions.md |
| New IDE on-demand workflow = manually included steering file, run as `/<filename>` | https://kiro.dev/docs/hooks/types.md |
| Custom agents: `.kiro/agents/*.md` or `.json`; tools, permission rules, model, `resources` (steering and skills must be listed) | https://kiro.dev/docs/custom-agents/creating.md |
| Property-based testing runs in the IDE only; PBT tasks are optional by default | https://kiro.dev/docs/specs/correctness.md |
| PBT limitation: a weak property passes while behaviour is wrong | https://kiro.dev/docs/specs/correctness.md |
| "Analyze Requirements" finds conflicts, ambiguities, missing edge cases; takes minutes | https://kiro.dev/docs/specs/analyze-requirements.md |
| Foundation steering: product.md, tech.md, structure.md; modes always, fileMatch, manual, auto | https://kiro.dev/docs/steering.md |
| A power = folder with `plugin.json`, optional `skills/` and `mcp.json`; installed via Powers panel, "Import power from a folder" | https://kiro.dev/docs/powers/create.md, https://kiro.dev/docs/powers/installation.md |
| Power MCP servers load only when the power activates (keywords), saving context | https://kiro.dev/docs/powers.md |
| CLI headless mode needs `KIRO_API_KEY` (Pro, Pro+, Pro Max, Power plans) | https://kiro.dev/docs/cli/headless.md |
| Cloudflare docs MCP server URL: https://docs.mcp.cloudflare.com/mcp | developers.cloudflare.com, MCP server portals page |
| chrome-devtools-mcp 1.12.0, Apache-2.0; supports Google Chrome only; collects usage stats unless `--no-usage-statistics` | npm, github.com/ChromeDevTools/chrome-devtools-mcp |
| fast-check 4.10.2 MIT; vitest 5.1.0 MIT; eslint-plugin-jsx-a11y 6.10.2 MIT | npm view, 2026-11-06 |

## 1. Custom agents (proposed, `.kiro/agents/`)

Read-only by default (least privilege). Each lists `file://.kiro/steering/**/*.md` and its power skill in `resources`.

| Id | Job | Tools | When we use it |
|----|-----|-------|----------------|
| A1 `a11y-reviewer` | Review UI code for keyboard-only use, screen reader announcements, focus, colour. Example: flags a live region that speaks while F is held | read | Checkpoints 3, 7, 12; before the video |
| A2 `cost-auditor` | Check server code against D37: no setInterval, no self-rescheduling alarm, every keep-awake path capped | read, shell limited to `grep`/`rg` | Before every deploy (task 11.1) |
| A3 `rules-auditor` | Check README, write-up, video script against quoted hard-rules.md lines | read | Before submission |
| A4 `spike-promoter` | Review a spike file before it is promoted into the app (project rule: review pass, no blind copy) | read | Tasks 2, 6, 8.2, 9 |

Write-up evidence: agent files, one review output per agent, issues each found.

## 2. Agent hooks (proposed, shell only, no credits)

| Id | Trigger | What it does | Why |
|----|---------|--------------|-----|
| H1 DONE | Stop | docs-sync-check: asks for one more turn only when code is newer than .kiro docs | Keeps PRD/ADR/evidence in sync |
| H2 | PreToolUse, matcher `shell` | Blocks `rm `, `git reset --hard`, `git push --force`, `git add -A`/`.`, any git add of `.spikes`; asks before `git commit`, `wrangler deploy`, `wrangler delete` and prints the D37 post-deploy checklist | Enforces user's safety rules. Reads only the command, never file contents (lesson from the removed secrets guard) |
| H3 | PreToolUse, write family (anchored regex) | Blocks writes whose target path is `.dev.vars` or inside `.git/` | `.dev.vars` makes Cloudflare ignore all .env files. Path only |
| H4 | SessionStart | Prints branch, uncommitted file count, next unchecked task in tasks.md, days to each deadline | New sessions start with the right context without the user retyping it |
| H5 | PostTaskExec | Runs typecheck + `vitest --run`; prints pass/fail | Every spec task ends verified |
| H6 (option) | Stop | Typecheck + tests + jsx-a11y lint; on failure exit 1 so the agent fixes it; capped at 2 retries per session | Catches errors before the user sees them. Needs a small per-session counter, so has a loop risk |

Not used: PostFileSave lint, because failures only warn the user and the agent does not see them (actions doc).

## 3. Spec-driven development

- S1 DONE: phase 1 spec, requirements-first: 17 requirements, 34 open questions decided by the user, design with 9 correctness properties, tasks traced to requirement ids.
- S2: Run "Analyze Requirements" on phase 1 before task 1 (spends credits, minutes). Record what it finds.
- S3: Phase 2 (blind mode) spec requirements-first; phase 3 (3D) spec design-first, to compare both spec styles.
- S4: Use a bugfix spec for the first real bug found during phase 1.
- S5: Spec vs vibe comparison from our own data: spikes were vibe coded (spike 02b needed 4 attempts to get the mic working); count rework per spec task the same way.

## 4. Steering

- T1 DONE: `project.md` always included (rules source quoted, stack, cost rules, accessibility). Replaced by T2/T3 on 2026-11-06 and moved to .trash/2026-11-06-steering-project-md/ (user approved).
- T2: Split into foundation files `product.md`, `tech.md`, `structure.md`.
- T3: fileMatch files so rules load only when relevant (smaller context, fewer credits): `accessibility.md` for `src/**/*.tsx`; `cost-rules.md` (D37) for server files; `voice.md` for the speech pipeline, referencing ADR002 with `#[[file:...]]`.
- T4: manual `rules-check.md` with `#[[file:scratchpad/hard-rules.md]]`, run as `/rules-check`.
- T5: Single source: steering points at power skills with `#[[file:...]]` instead of copying them.

## 5. MCP

- M1: Cloudflare docs: keep local grep of `ext-docs/` (current rule) or add the Cloudflare docs MCP inside our own power so it loads only for Cloudflare work.
- M2: Cloudflare API MCP (already configured at user level, enabled): read Durable Object duration after each deploy (D37) instead of hand-written curl calls. Needs a check of what access it requests.
- M3: chrome-devtools-mcp (disabled now): drive Chrome for keyboard-only flows, read the accessibility tree and console errors. Start with `--no-usage-statistics`. Needs a short spike: can it hold F for 2 s and use a fake mic?
- M4: Not planned: Neon MCP (phase 1 storage is Durable Object SQLite + D1), our own MCP server (over-engineering).

## 6. Property-based testing (fast-check, IDE)

- P1: The 9 design properties. Proposal: make all 9 required (they are pure logic, cheap to run), not optional.
- P2: Record every counterexample Kiro finds, with the shrunk input, in .kiro/evidence. This answers "did PBT catch issues".
- P3: Experiment: break the code on purpose (for example let the reducer accept quantity 21) and confirm the property fails. This proves each property is strong enough.

## 7. Our own powers (`.kiro/powers/`)

| Id | Keywords | Contents |
|----|----------|----------|
| W1 `vm-voice-a11y` | screen reader, voiceover, keyboard, push-to-talk, aria-live | Skill with rules for voice-first UI (silent screen reader while F held, focus order, spoken cues, colour), each with severity and canonical fix text; report schema; script that runs jsx-a11y lint and our own checks with exit codes |
| W2 `cost-guard` | cost, alarm, websocket, hibernate, keepalive, timer | Skill with D37 rules as checks; script that scans server code for loops and missing caps; post-deploy skill that reads object duration |
| W3 `voice-commerce` (later) | speech, tts, store assistant, cart | Speech_Rewriter rules, confirmation protocol (ADR002), eval report schema and runner |

Installed once per machine with "Import power from a folder". Judges can import them from the repo.

## Decisions (user, 2026-11-06: "agree with all your recommendations. proceed")

| # | Decision |
|---|----------|
| K1 | Custom agents: build A1 `a11y-reviewer` and A2 `cost-auditor` now. A3, A4 not built |
| K2 | Hooks: add H2 (shell guard), H3 (write guard), H4 (SessionStart), H5 (PostTaskExec). H6 (fix-until-green Stop hook) not built: exit 1 loops |
| K3 | Powers: build W1 `vm-voice-a11y` and W2 `cost-guard` now, inside `.kiro/powers/`. Agents load their skills, so rules live in one place |
| K4 | MCP: chrome-devtools-mcp spike when the store page exists (task 8.7); Cloudflare API MCP for analytics after an access check (task 11.2) |
| K5 | PBT: all 9 properties required, not optional |
| K6 | Analyze Requirements: run on phase 1 (IDE button; started by the user) |
| K7 | Naming: Kiro artifacts (agents, powers, hooks) avoid naming the hosting vendor: "cost auditor", "cost guard" (user, 2026-11-06) |

## Corrections

- PRD03 said custom agents do not get steering unless listed in `resources`. Current docs (configuration-reference.md, "Disabling default resource inheritance") say custom agents inherit steering, skills and AGENTS.md by default (`chat.disableInheritingDefaultResources` = false). Our agents still list their power skills explicitly.
