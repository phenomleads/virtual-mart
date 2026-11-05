# ADR 001: Platform and voice pipeline

Status: Accepted for phase 1 (2026-11-04). Updated 2026-11-05 with spike 02a. Review after phase 1.

## Context
Solo build, deadline 2026-12-04 14:00 PT (own target 2026-11-25). Priorities: cost and accuracy first, latency second (PRD01 D12).

## Decision
- Hosting/API: Cloudflare Workers (paid plan) with Hono. Data: D1 to start, Neon if D1 limits hurt.
- Store assistant voice: `withVoice` from `agents/voice` (agents 0.33.0, latest on npm 2026-11-05, released 2026-11-03) on a Durable Object, one per shopper: Flux STT -> LLM with tools -> Aura TTS. `@cloudflare/voice` is deprecated (Cloudflare voice docs, Nov 2026); v0.5.0 only re-exports `agents/voice`. Use the `turnmetrics` client event (per-turn stage timings, added in voice v0.4.0) to measure latency in spike 02b.
- Newer Cloudflare options checked 2026-11-05: Realtime SFU WebSocket adapter GA (2026-09-30) lets a Durable Object receive WebRTC audio (WebRTC was much faster than WebSocket in Stream's S2S tests); Clef / Clef-flash decision models (2026-10-01, ~40-200 ms typed answers) could classify intent ("add", "question", "yes/no") faster than an LLM. Neither adopted yet; candidates if latency stays above target.
- Push-to-talk on the client: start the call muted; hold F unmutes (after the spoken "assistant on" finishes, D23); release mutes. The VoiceClient stops sending audio while muted and sends end_of_speech when muted mid-speech (read from agents/dist/voice/client.js). To be confirmed in spike 02b.
- Store assistant behaviour: ADR002 (LLM proposes, code confirms).
- LLM (PRD01 D16): gemma-4-26b with hidden reasoning off (`reasoningEffort: null`) is primary; glm-4.7-flash is the fallback when gemma errors or returns nothing. Hidden reasoning was the main cause of 7 s turns.
- Priority order: accuracy > cost > latency (PRD01 D12).
- Speech-to-speech: PENDING until a working MVP (PRD01 D26). Nova Sonic first; it must match the pipeline on the spike 02 eval before cost counts. Research: .kiro/evidence/research/r01-speech-to-speech-costs.md.
- Friends room: Cloudflare RealtimeKit, audio-only preset, push-to-talk.
- Rate limiting for shared judge login: Durable Objects.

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
| Spike 02b spoken test (STT accuracy, push-to-talk via mute, audio timing) | TODO (user) |
| Flux billing basis (audio sent vs session) | OPEN |
| RealtimeKit room spike | TODO |
| AWS Nova Sonic / Omni accuracy + cost check | PENDING (after MVP) |
