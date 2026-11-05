# Kiro usage evidence

Running log of how Kiro features were used, for the "How Kiro was used" write-up and the video's closing segment. Add an entry whenever a Kiro feature changes how we work. Link to the file, commit, or screenshot.

| Date | Kiro feature | What we did | Outcome / evidence |
|------|--------------|-------------|--------------------|
| 2026-11-04 | IDE chat (planning) | Reviewed official rules against the idea; corrected two unsupported claims by quoting the rules | .kiro/prd/prd01.md |
| 2026-11-04 | Chat file references (#File) | Pointed Kiro at local Cloudflare docs and the Kiro docs index so answers cite sources | prd01.md section 5 |
| 2026-11-04 | Steering | Added always-included project rules (rules source, stack, license and accessibility checks) | .kiro/steering/project.md |
| 2026-11-04 | IDE chat (planning) | Re-scoped into 3 phases; logged every question and decision; added ADR001 | .kiro/prd/prd01.md sections 3-6, .kiro/adr/adr001-platform.md |
| 2026-11-04 | Kiro docs (`.md` twins) | Read specs, PBT, steering, hook types, custom agents, memory, powers, Crew apps; turned findings into a feature plan | .kiro/prd/prd03-kiro-features.md |
| 2026-11-04 | Memory | Saved repo-scoped memory "virtual-mart-working-rules" (tag virtual-mart; later updated with env-file and spike-reuse rules) so new sessions follow this project's rules without leaking into other projects | Kiro Memory view, scope repo:github/phenomleads/virtual-mart |
| 2026-11-04 | Steering | Updated docs path (ext-src -> ext-docs) and added the `.spikes/` rule after the user renamed folders | .kiro/steering/project.md |
| 2026-11-04 | Hooks (experiment, reverted) | Tried a PreToolUse hook to stop the agent reading/printing secrets. It went live mid-session and, because it scanned the full tool input (file contents, not just paths), it blocked ordinary doc edits that merely mentioned the file name. Removed at the user's request. Lesson: PreToolUse guards should match on tool name + target path only, and hooks must be designed with the user before adding | hook files deleted; this row |
| 2026-11-04 | Shell (secrets by name) | Verified the Cloudflare API token by loading .env.local and printing only success/status from the verify endpoint (account-owned token, active) | this chat |
| 2026-11-04 | Spike-first (evidence-based) | Built spike 01 to test F/J hold-to-talk under VoiceOver before committing to the design; hypotheses written down before results | .kiro/evidence/spikes/spike01-ptt-keys.md |
| 2026-11-04 | Spike-first (result) | Spike 01 PASS: F/J hold-to-talk works under VoiceOver with Quick Nav on and off. Rejected one hypothesis (Quick Nav would capture keys) and dropped a planned workaround (role="application") because evidence showed it unnecessary. Log analysis also surfaced two new design questions (accidental taps, our speech leaking into the mic) | .kiro/evidence/spikes/spike01-ptt-keys.md |
| 2026-11-05 | Spike-first + eval harness | Built an automated eval (10 shopping requests x 3 repeats x 5 models) instead of picking a model by feel. 5 iterations; each change (prompt, code guard, context) measured. Safety (no unconfirmed cart change) held in all 700 turns because of design, not model | .kiro/evidence/spikes/spike02-store-assistant-llm.md, .spikes/store-assistant-voice/results/ |
| 2026-11-05 | ADR from evidence | Spike results turned into ADR002 (LLM proposes, code confirms) and a cost model in ADR001 showing TTS, not the LLM, drives cost | .kiro/adr/adr002-store-assistant-human-in-the-loop.md, adr001-platform.md |
| 2026-11-05 | Local docs grep + reading library source | Cloudflare docs say `@cloudflare/voice`; reading node_modules showed it now re-exports `agents/voice`, and showed exactly how mute stops audio (basis for push-to-talk) | adr001-platform.md |
| 2026-11-05 | Measure before optimising | User asked if we need a search engine for speed. Timed every part of a turn: search 0.02-0.16 ms, so no. Found the real cause (hidden model reasoning on by default, two model calls per turn) by reading the model's schema in the local docs; fix cut gemma from 7.2 s to 2.5 s at 60/60 accuracy | .kiro/evidence/spikes/spike02-store-assistant-llm.md (addendum) |
| 2026-11-05 | Pricing from the source | Nova Sonic prices pulled from AWS's official Price List API (the pricing web page renders prices with JavaScript, so a fetch showed none). Other S2S vendors marked as secondary sources | .kiro/evidence/research/r01-speech-to-speech-costs.md |
| 2026-11-05 | Bulk rename with verification | "clerk" -> "store assistant" across all .kiro docs, spike code and file names; grep confirms 0 remaining; typecheck passes | PRD01 D25 |
| 2026-11-05 | Hooks (Stop, shell command) | Chose the cheapest docs-sync automation: a stateless shell script on Stop. It compares modification times of changed code/spike files with .kiro docs and asks for one more turn only when docs are older. No LLM call when docs are current. Tested 3 cases (stale, still stale, updated) | .kiro/hooks/docs-sync-check.json, .kiro/hooks/scripts/docs-sync-check.sh |
| 2026-11-05 | Spike on the real platform | Deployed the store assistant as a Durable Object voice agent and drove it with scripted text turns over the real protocol: 15/15 correct, decision median 1.8 s inside Cloudflare, CPU per turn read from `wrangler tail` (max 41 ms) instead of estimated | .kiro/evidence/spikes/spike02b-store-assistant-voice.md |
| 2026-11-05 | User test drives design | First spoken test failed (mic not enabled in Chrome, no explanation shown). Turned it into a requirement (D30, setup phase like Meet's pre-join) with fix steps taken from Google's and Apple's own help pages, spoken for blind shoppers | .kiro/evidence/spikes/spike02b-store-assistant-voice.md (addendum) |
| 2026-11-05 | Reading library source to find a silent failure | Store page never opened the mic. Reading VoiceClient.startCall in node_modules showed it returns silently when the WebSocket is not yet connected (no throw, no getUserMedia). Fixed the order and made every error visible; added a live pipeline view (D31) | .kiro/evidence/spikes/spike02b-store-assistant-voice.md (attempt 2) |

## Docs sync log

One line when the docs-sync hook fired but nothing needed recording (keeps the hook stateless).

| Date | Why no doc change |
|------|-------------------|
