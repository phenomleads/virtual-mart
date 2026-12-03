---
name: "post-deploy-check"
description: "After every deploy, reads how long server objects stayed awake from the hosting analytics and records it, so a leaked timer or open call shows up within hours instead of on the bill. Use right after a deploy, after a long idle test, or when asked whether the app is costing money while nobody uses it."
license: "MIT"
metadata:
  author: "phenomleads"
  version: "1.0.0"
---

# Post-deploy duration check

## Why

Static checks (skill `cost-check`) cannot prove a cap works at runtime. The bill is driven by how long objects stay awake, so we measure that directly after each deploy (PRD01 D37, ADR001 rule 5).

## Steps

1. Note the deploy time and version id from the deploy output.
2. Wait at least one full hour, or run the planned idle test (task 11.2: one store tab open and idle for 1 hour).
3. Query the analytics dataset named in ADR001 rule 5 for the hours since the deploy: `duration` (GB-s), `activeTime`, request count, grouped by hour. Use the analytics MCP tool if it is enabled; otherwise the query in ADR001.
4. Compare with the baseline below. Record the numbers in `.kiro/evidence/` (one row per check) even when they look fine.

## Thresholds

| Check | Pass | Action on fail |
|---|---|---|
| Hour with no users | activeTime 0 s, duration 0 GB-s | A timer or socket keeps objects awake: run `cost-check`, then search for the cap that did not fire |
| Idle store tab, 1 hour | object closes by the 1-hour connection cap; activeTime after that 0 s | The connection cap is not enforced: fix before the next deploy |
| Normal testing hour | same order as the baseline | Find which class grew and why |

Baseline (spike testing, 2026-11-05, ADR001): 46.0 GB-s and 359 s active in the busiest hour, against 400,000 GB-s included per month.

## Rules

- Never print credentials. Load them from `.env.local` into the command only.
- If the numbers cannot be read, say so and record "not measured"; never estimate them.
