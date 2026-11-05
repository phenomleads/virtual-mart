# ADR 001: Platform and voice pipeline

Status: Accepted for phase 1 (2026-11-04). Review after phase 1.

## Context
Solo build, deadline 2026-12-04 14:00 PT. Priorities: cost and accuracy first, latency second (PRD01 D12).

## Decision
- Hosting/API: Cloudflare Workers (paid plan) with Hono. Data: D1 to start, Neon if D1 limits hurt.
- Clerk voice: `@cloudflare/voice` on a Durable Object (one per shopper): STT -> LLM with tools -> TTS.
- Friends room: Cloudflare RealtimeKit, audio-only preset, push-to-talk.
- Rate limiting for shared judge login: Durable Objects.

## Alternatives (to re-evaluate)
- AWS: Amazon Nova Sonic (speech-to-speech), Chime SDK (rooms), Lambda. Compare cost per shopper-hour and tool-calling accuracy after phase 1.

## Checklist
| Item | Status |
|------|--------|
| Voice clerk spike | TODO |
| RealtimeKit room spike | TODO |
| AWS cost comparison | POSTPONED |
