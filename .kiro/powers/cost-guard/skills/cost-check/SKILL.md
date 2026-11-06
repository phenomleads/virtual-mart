---
name: "cost-check"
description: "Checks server and browser code for patterns that keep paid server objects awake or loop forever (setInterval, recurring or self-rescheduling alarms, raw setTimeout, keep-awake calls without a cap, infinite loops, non-hibernating WebSockets). Use before every deploy, when reviewing timer, alarm, socket or call code, or when asked why a cost check fired."
license: "MIT"
metadata:
  author: "phenomleads"
  version: "1.0.0"
---

# Cost check

## Overview

Virtual Mart pays per second that a per-user server object is awake (PRD01 D37, ADR001). One leaked timer or self-rescheduling alarm can keep an object awake for days. This skill encodes the six cost rules as static checks. Each rule has an id, a severity and a canonical fix text, so reports stay consistent between the script, the `cost-auditor` agent and code review.

Run the reference script:

```bash
mise exec node@24 -- node .kiro/powers/cost-guard/skills/cost-check/scripts/check.mjs src
```

## The cap annotation

Some calls are allowed only when a hard cap exists. Mark them with a comment on the same line or up to 3 lines above:

```ts
// cost-cap: SERVER_CALL_CAP_MS (150 s), cleared in endCall()
this.keepAlive();
```

The text after `cost-cap:` must name the constant or the code that ends it. A bare `// cost-cap:` with nothing after it does not count.

## The six rules

### COST-1 No setInterval (error)

**Rule:** `setInterval(` is never used, in server or browser code. Repeating work is a loop that nothing guarantees will stop.

**Canonical fix text:** `Use a one-shot timer from the timer registry and schedule the next one only from a capped state machine`

```ts
// VIOLATION
setInterval(sendHeartbeat, 30_000);
// VALID: one-shot, tracked, cleared on end
timers.once("reply-timeout", REPLY_TIMEOUT_MS, onTimeout);
```

### COST-2 No recurring or self-rescheduling alarms (error)

**Rule:** No recurring schedule APIs (`scheduleEvery(`, cron strings passed to `schedule(`). Inside an `alarm()` / `onAlarm()` handler, no call to `setAlarm(` or `schedule(`.

**Canonical fix text:** `Alarms are one-shot; reschedule only from a user action, never from the alarm itself`

### COST-3 Raw setTimeout only inside the timer registry (error)

**Rule:** `setTimeout(` appears only in the timer registry module (`timers.ts`). Everything else calls the registry, so `clearAll()` on call end clears every timer (design Property 8).

**Canonical fix text:** `Create the timer through the timer registry so clearAll() can cancel it`

### COST-4 Keep-awake calls need a cap (error)

**Rule:** `keepAlive(`, `keepAliveWhile(`, `setAlarm(`, `schedule(` and `waitUntil(` need a `cost-cap:` annotation naming the cap.

**Canonical fix text:** `Add a hard cap and a 'cost-cap: <cap>' comment naming it`

### COST-5 No infinite loops (error)

**Rule:** No `while (true)`, `while (1)` or `for (;;)`. Retry loops use a constant maximum (`for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++)`).

**Canonical fix text:** `Bound the loop with a named maximum`

### COST-6 WebSockets must hibernate (error)

**Rule:** Server code does not call `.accept()` on a WebSocket. Use the hibernation API (`ctx.acceptWebSocket(ws)`) or the SDK's connection handling, so an idle socket does not keep the object awake.

**Canonical fix text:** `Accept sockets with the hibernation API (ctx.acceptWebSocket)`

## Report

The script prints one JSON report on stdout (schema: `references/report-schema.json`) and a short summary on stderr.

```json
{ "rule": "COST-1", "severity": "error", "file": "src/server/agent.ts", "line": 42,
  "issue": "setInterval keeps running until cleared", "fix": "Use a one-shot timer from the timer registry and schedule the next one only from a capped state machine" }
```

| Exit code | Meaning |
|---|---|
| 0 | Ran; no errors (warnings may exist) |
| 1 | Ran; at least one error |
| 2 | Usage or file read error |

## Best practices

- Static checks cannot prove a cap works. Each cap also needs a test (design Property 8) and the post-deploy duration check (skill `post-deploy-check`).
- Never silence a rule by renaming the call. If a rule is wrong for a case, change this skill and the script together and record why in .kiro/evidence.
- Test files (`*.test.ts`) are skipped; tests may use fake timers.
