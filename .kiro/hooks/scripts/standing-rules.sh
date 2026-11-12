#!/usr/bin/env bash
# Post Compaction hook (shell command, no model, no credits): after a long chat is summarized, puts the
# user's standing rules back into the agent's context. A summary can drop them; these must never drop.
cat <<'RULES'
Standing rules for Virtual Mart (restored after compaction):
- Never delete files, apps or data. Move files to .trash/<date>-<name> after the user approves the exact list.
- The user commits and pushes. Stage nothing yourself; never stage .spikes/, .spike-out/, .env files or .kiro/settings/mcp.json.
- Ask before architecture, vendor or scope decisions, with 2-3 options. Stop and report blockers at once.
- Accuracy > cost > latency. No bill shocks: every timer, alarm and keep-awake call has a hard cap (PRD01 D37).
- Test on the live site, not localhost. Times in Toronto time (EST). American English.
- Do not touch the system Node 24 install. Scratch files go in .spike-out/, never /tmp.
- Chrome DevTools MCP may be used for your own tests; tell the user when you are done so they can turn it off and restart Chrome before their VoiceOver test (PRD01 D68).
- Do not add entries to .kiro/evidence/ unless the user asks.
- Keep PRD01, ADR001 and the phase 2 spec in sync with code; use addendums, not new specs.
RULES
exit 0
