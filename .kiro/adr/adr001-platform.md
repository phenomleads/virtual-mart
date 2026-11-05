# ADR 001: Platform and voice pipeline

Status: Accepted for phase 1 (2026-11-04). Updated 2026-11-05 with spike 02a. Review after phase 1.

## Context
Solo build, deadline 2026-12-04 14:00 PT (own target 2026-11-25). Priorities: cost and accuracy first, latency second (PRD01 D12).

## Decision
- Hosting/API: Cloudflare Workers (paid plan) with Hono. Data: D1 to start, Neon if D1 limits hurt.
- Store assistant voice: `withVoice` from `agents/voice` (agents 0.33.0, latest on npm 2026-11-05, released 2026-11-03) on a Durable Object, one per shopper: Flux STT -> LLM with tools -> Aura TTS. `@cloudflare/voice` is deprecated (Cloudflare voice docs, Nov 2026); v0.5.0 only re-exports `agents/voice`. Use the `turnmetrics` client event (per-turn stage timings, added in voice v0.4.0) to measure latency in spike 02b.
- Newer Cloudflare options checked 2026-11-05: Realtime SFU WebSocket adapter GA (2026-09-30) lets a Durable Object receive WebRTC audio (WebRTC was much faster than WebSocket in Stream's S2S tests); Clef / Clef-flash decision models (2026-10-01, ~40-200 ms typed answers) could classify intent ("add", "question", "yes/no") faster than an LLM. Neither adopted yet; candidates if latency stays above target.
- Push-to-talk (revised 2026-11-05, spike 02b): NOT mute. Muting stops all audio and Flux STT closes 5.0 s after audio stops, which ended calls and cut off replies. A custom VoiceAudioInput sends silence while F is not held and real audio while held; release sends end_of_speech. One call per F press (PRD01 D32), with browser and server cost caps (D33). The F release ends a request (D36): the server collects Flux's sentences in `afterTranscribe` while F is held and submits them as one turn after release. Replies pass through `beforeSynthesize` for speech-friendly words (D35).
- Store assistant behaviour: ADR002 (LLM proposes, code confirms).
- LLM (PRD01 D16): gemma-4-26b with hidden reasoning off (`reasoningEffort: null`) is primary; glm-4.7-flash is the fallback when gemma errors or returns nothing. Hidden reasoning was the main cause of 7 s turns.
- Priority order: accuracy > cost > latency (PRD01 D12).
- Speech-to-speech: PENDING until a working MVP (PRD01 D26). Nova Sonic first; it must match the pipeline on the spike 02 eval before cost counts. Research: .kiro/evidence/research/r01-speech-to-speech-costs.md.
- Friends room: Cloudflare RealtimeKit, audio-only preset, push-to-talk.
- Rate limiting for shared judge login: Durable Objects.

## WARNING: Durable Object cost safety (PRD01 D37, user 2026-11-05)
Durable Objects bill compute duration while awake (ext-docs/.../durable-objects/platform/pricing.mdx: inactive objects incur no duration charges; pending I/O can keep an object in memory up to 15 minutes; the Hibernation API cuts WebSocket duration charges). A forgotten loop or open call can bill around the clock.
Rules for every Durable Object we write:
1. No loops: no self-rescheduling alarms, no `setInterval`, no uncapped retries.
2. Timers are one-shot `setTimeout`, cleared in `onCallEnd` (spike 02b: `#callTimers`, `#ptt` flush timers).
3. Anything that keeps the object awake is capped. The voice mixin calls `keepAlive()` per call (agents/dist/voice/index.js), which runs an alarm heartbeat every 30 s (`keepAliveIntervalMs`, agents src) and is released on call end; our 150 s server cap (`forceEndCall`) bounds it.
4. WebSockets must hibernate when idle (to verify for the Agents SDK default: OPEN).
5. After each deploy, check `durableObjectsPeriodicGroups` (duration, activeTime) in the GraphQL analytics API and record it.
Evidence 2026-11-05 (all spike testing, account-wide, hourly): 09:00 1,979 requests / 46.0 GB-s / 359 s active; 10:00 1,984 / 30.2 GB-s / 236 s; 11:00 571 / 7.3 GB-s / 56 s. 400,000 GB-s are included each month on the paid plan, so a full day of testing used about 0.02% of it.

## Friends room (PRD01 D38, D39)
- Engine: RealtimeKit with the official Core SDK `@cloudflare/realtimekit` 2.0.4 (Apache-2.0). Voice preset `vm_voice_friend` (view type AUDIO_ROOM, cloned from `group_call_participant`; the create-preset API docs list only GROUP_CALL, LIVESTREAM, LIVESTREAMER, WEBINAR, but AUDIO_ROOM was accepted).
- Playback: the Core SDK does not play remote audio; use the official `rtk-participants-audio` component from `@cloudflare/realtimekit-ui` (repo Apache-2.0) and nothing else from the UI kit. Mic enable/disable calls must not overlap (SDK error ERR1100), so they are queued.
- Hold J: `self.enableAudio()` + remote audio tracks `enabled = true`. Release: `self.disableAudio()` + remote tracks `enabled = false` (hear nothing). F and J never active together.
- Cost: audio-only participant $0.0005/min. Caps: hold 30 s, leave after 10 min without J, leave at 30 min, leave on page close; server-side cap TODO (phase 1).
- Join tokens are minted server-side with an API token. Spike minted them on the laptop. Phase 1 Worker uses the existing account token as a Worker secret (PRD01 D41, user choice); a narrower token is postponed, risk recorded in D41.
- Spike cleanup 2026-11-05: both spike Workers deleted; RealtimeKit has no delete-app API, so spike meetings were set INACTIVE and the empty app remains.

## Cost model (per store assistant turn, list prices 2026-11-04)
| Part | Price | Per turn estimate |
|------|-------|-------------------|
| STT Deepgram Flux | $0.0077 / audio minute | 5 s speech = $0.00064 |
| LLM glm-4.7-flash (thinking on) | $0.0605 / $0.40 per M tokens | ~1,740 in / 164 out = $0.00017 |
| LLM gemma-4-26b (thinking off, pre-search) | $0.10 / $0.30 per M tokens | measured $0.00009 |
| TTS Deepgram Aura-1 | $0.015 / 1k characters | 200 chars = $0.003 |
| Total | | ~$0.0038 |
TTS dominates. Open: whether Flux bills for audio sent or for the whole open session (matters for push-to-talk with a call kept open).

## Alternatives (to re-evaluate)
- AWS: Amazon Nova Sonic (speech-to-speech), Chime SDK (rooms), Lambda. Compare cost per shopper-hour and tool-calling accuracy after phase 1.

## Checklist
| Item | Status |
|------|--------|
| Spike 02a: store assistant LLM accuracy + cost (text) | DONE |
| Spike 02b: voice agent on a Durable Object (text turns, CPU time) | DONE: 15/15 correct, decision median 1.8 s, CPU max 41 ms per turn |
| Spike 02b: push-to-talk via mute | REJECTED (STT drops 5 s after audio stops); replaced by silence frames (D34), verified 150 s keep-alive |
| Spike 02b spoken test (STT accuracy, full reply playback) | TODO (user) |
| Flux billing basis (audio sent vs session): with silence frames both are the same, so it no longer changes the design; cost bounded by D33 | CLOSED |
| Spike 02b store assistant voice | DONE (user confirmed working, 11-05) |
| RealtimeKit room spike (spike 03) | DONE, PASS on two laptops |
| Idle WebSocket hibernation check (D37) | OPEN |
| AWS Nova Sonic / Omni accuracy + cost check | PENDING (after MVP) |
