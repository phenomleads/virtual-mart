---
inclusion: fileMatch
fileMatchPattern: ["src/server/**/*.ts", "src/client/**/push-to-talk*.ts", "src/client/**/room*.ts", "src/**/timers.ts"]
---

# Cost rules (loaded for server, timer, call and socket code)

WARNING, Durable Object cost (PRD01 D37, ADR001): no loops (no self-rescheduling alarms, no setInterval, no uncapped retries); one-shot timers cleared on call end; every keep-awake path (keepAlive, open calls, RealtimeKit rooms) has a hard cap; idle WebSockets must hibernate; check DO duration in analytics after each deploy.

- The exact checks, severities and fix texts are in the cost-guard power, skill `cost-check` (#[[file:.kiro/powers/cost-guard/skills/cost-check/SKILL.md]]). `pnpm run verify` runs its script.
- Mark every allowed keep-awake call with `// cost-cap: <constant or code that ends it>`.
- Caps table: .kiro/specs/phase1-core-engine/design.md. Before a deploy, the user runs the `cost-auditor` agent; after a deploy, the `post-deploy-check` skill.
