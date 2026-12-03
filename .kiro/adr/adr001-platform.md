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
- Chat room: Cloudflare RealtimeKit, audio-only preset, push-to-talk.
- Rate limiting for shared judge login: Durable Objects.

## WARNING: Durable Object cost safety (PRD01 D37, user 2026-11-05)
Durable Objects bill compute duration while awake (ext-docs/.../durable-objects/platform/pricing.mdx: inactive objects incur no duration charges; pending I/O can keep an object in memory up to 15 minutes; the Hibernation API cuts WebSocket duration charges). A forgotten loop or open call can bill around the clock.
Rules for every Durable Object we write:
1. No loops: no self-rescheduling alarms, no `setInterval`, no uncapped retries.
2. Timers are one-shot `setTimeout`, cleared in `onCallEnd` (spike 02b: `#callTimers`, `#ptt` flush timers).
3. Anything that keeps the object awake is capped. The voice mixin calls `keepAlive()` per call (agents/dist/voice/index.js), which runs an alarm heartbeat every 30 s (`keepAliveIntervalMs`, agents src) and is released on call end; our 150 s server cap (`forceEndCall`) bounds it.
4. WebSockets must hibernate when idle. Verified 2026-11-07 (task 11.2): one store socket left open and silent for 65 min used 3.6 s active / 0.46 GB-s, all at connect and close. A second object stayed awake 15 min with 0 ms CPU: a socket upgrade cancelled by the browser, kept in memory by the 2026-10-01 default that pending I/O prevents eviction for up to 15 min. Reproduced, then fixed with the compatibility flag `durable_object_io_tasks_do_not_prevent_eviction` (rule 6).
6. Compatibility flag `durable_object_io_tasks_do_not_prevent_eviction` stays on (PRD01 D59). Without it, any pending I/O (timer, `waitUntil`, RPC, cancelled request) keeps an object billed for up to 15 min after the shopper is gone. Trade-off: work still pending when no client is connected can be cut off; ShopperAgent has no such work (calls end with the socket; the room voice cap is an alarm at the room's end, which wakes the object by itself). Before changing compatibility_date, re-read the compatibility flags list for new keep-awake defaults.
8. Block party server cap (2026-11-07): RealtimeKit's kick API must be called with `participant_ids` (the meeting participant id saved at join). `custom_participant_ids` answers 200 but removes nobody. The cap is tested end to end with scripts/e2e/room-shutdown.mjs `nocaps` (browser caps disabled); re-run it after any RealtimeKit change. Update 2026-11-09 (neighborhood rooms, PRD01 D90): each of the 4 rooms has its own meeting (`RTK_ROOM_MEETINGS` in wrangler.jsonc, created by scripts/realtime-setup.mjs), so ShopperAgent keeps one participant id per room. The server cap is now one one-shot alarm at the end of the room's hour (at most 1 hour after a join), set at each join and replacing the old 20-minute alarm; leaving or changing rooms kicks at once. The voice chat's size limit is the room's place limit (5), checked by the Registry, so the token route no longer reads `live_participants`. Update 2026-11-23 (PRD01 D98): the 4 fixed rooms are replaced by public rooms in 11 curated areas (6 Toronto, 5 San Francisco). Each area has one reusable meeting in `Registry.area_meetings`, created on first use (at most 11). `RTK_ROOM_MEETINGS` stays in wrangler.jsonc only as the fallback in `roomConfig` when no saved meeting id is passed. Besides the end-of-hour alarm, the server kicks the participant by id in `ShopperAgent.leaveRoom(visit)` (POST /api/room/leave, sent when the browser leaves) and in `closeIdleConnections()` when it closes the shopper's last idle socket. The browser leaves the meeting 2 s after J is released (`ROOM_AFTER_RELEASE_MS`, one-shot, cleared on the next J press).
7. Idle tabs (PRD01 D62): the browser pauses after 30 min without input; the server backstop is two one-shot alarms per connect (31 and 61 min) that close idle or 1-hour-old sockets. Each alarm wakes the object once (well under a second), is cancelled when the last tab closes and never reschedules (cost rule COST-2).
9. Slow classification interim timer (2026-11-21, Phase 3 F8, PRD01 D97): `ShopperAgent.#withInterim` sets one-shot timer `interim:<connection.id>` for `INTERIM_MS = 3000` around `classifyAnswer` and `classifyAllergyChange` to speak `"One moment."` at most once per turn if classification exceeds 3 s. The timer is cleared in `finally`, `onCallEnd` and `onClose`.
10. Private room meetings (2026-11-21, Phase 3 F1, PRD01 D97): each creator gets at most one RealtimeKit meeting stored in `Registry.user_meetings` (reused across all future private rooms by that creator, bounded by `MAX_USERNAMES = 15`). `ShopperAgent.joinRoom(key, endsAt, meetingId?)` uses the same one-shot end-of-hour kick alarm (`endRoomVisit`) as public rooms, and the same leave and idle kicks (rule 8, update 2026-11-23). Total reusable meetings: at most 11 area meetings plus 15 creator meetings.
5. After each deploy, check `durableObjectsPeriodicGroups` (duration, activeTime) in the GraphQL analytics API and record it.
Evidence 2026-11-05 (all spike testing, account-wide, hourly): 09:00 1,979 requests / 46.0 GB-s / 359 s active; 10:00 1,984 / 30.2 GB-s / 236 s; 11:00 571 / 7.3 GB-s / 56 s. 400,000 GB-s are included each month on the paid plan, so a full day of testing used about 0.02% of it.

## Chat room (PRD01 D38, D39)

Motivation (PRD01 D81, user 2026-11-07): the room, now called the Block party, is for friends and neighbors. Shoppers invite their neighbors so they can share one delivery and split the fee ($10.00 among up to 10). The store benefits from more deliveries going out together at the same time of day, and may waive or reduce separate delivery fees. Later: addresses, to check distance and real cost.
- Engine: RealtimeKit with the official Core SDK `@cloudflare/realtimekit` 2.0.4 (Apache-2.0). Voice preset `vm_voice_friend` (view type AUDIO_ROOM, cloned from `group_call_participant`; the create-preset API docs list only GROUP_CALL, LIVESTREAM, LIVESTREAMER, WEBINAR, but AUDIO_ROOM was accepted).
- Playback: the Core SDK does not play remote audio; use the official `rtk-participants-audio` component from `@cloudflare/realtimekit-ui` (repo Apache-2.0) and nothing else from the UI kit. Mic enable/disable calls must not overlap (SDK error ERR1100), so they are queued.
- Hold J: `self.enableAudio()` + remote audio tracks `enabled = true`. Release: `self.disableAudio()` + remote tracks `enabled = false` (hear nothing). F and J never active together.
- Cost: audio-only participant $0.0005/min. Caps: hold 30 s, leave after 10 min without J, leave at 30 min, leave on page close; server-side cap TODO (phase 1).
- Join tokens are minted server-side with an API token. Spike minted them on the laptop. Phase 1 Worker uses the existing account token in Cloudflare Secrets Store (PRD01 D41, D44); a narrower token is postponed, risk recorded in D41.
- Spike cleanup 2026-11-05: both spike Workers deleted; RealtimeKit has no delete-app API, so spike meetings were set INACTIVE and the empty app remains.
- Phase 1 build 2026-11-06 (PRD01 D57): app `virtual-mart` b581b1d2, preset `vm_voice_chat`, meeting bbba79a1 (ids in wrangler.jsonc vars; created by scripts/realtime-setup.mjs). Answers to design risks Q5: join tokens are JWTs valid 100 days and cannot be shortened (concepts/participant.mdx), so the 20-minute limit uses POST .../meetings/{id}/active-session/kick with custom_participant_ids; the room size comes from GET .../active-session (live_participants; 404 = empty). Returning shoppers reuse their participant record via the refresh-token endpoint. Code: src/server/realtime.ts, src/client/room/.

## Tech stack (PRD01 D5, spikes 02b and 03; versions checked on npm 2026-11-06 at scaffold, pinned exactly in package.json)

| Layer | Choice | Version | Licence / notes |
|-------|--------|---------|-----------------|
| Language | TypeScript | 5.9.3 (7.0.2 exists; pinned per user) | Apache-2.0 |
| UI | React, react-dom | 19.3.1 | MIT |
| Routing | TanStack Router + router-plugin (file routes) | 1.170.46 / 1.168.48 | MIT |
| Build | Vite + @vitejs/plugin-react + @cloudflare/vite-plugin | 8.3.6 / 6.2.1 / 1.67.0 | MIT |
| API on the edge | Hono on Cloudflare Workers | 4.13.16 | MIT |
| Deploy tool | wrangler | 4.158.0 | MIT OR Apache-2.0 |
| Store assistant | Agents SDK `agents/voice` on Durable Objects | agents 0.33.0 | MIT; `@cloudflare/voice` deprecated |
| LLM calls | AI SDK `ai` + `agents/models/ai-sdk` createAI | ai 7.0.163 | Apache-2.0 |
| Schemas | zod | 4.6.7 | MIT |
| Speech to text | Workers AI Deepgram Flux | @cf/deepgram/flux | $0.0077 / audio min |
| LLM | gemma-4-26b (primary), glm-4.7-flash (fallback), reasoning off | Workers AI | D16 |
| Text to speech | Workers AI Deepgram Aura-1 | @cf/deepgram/aura-1 | $0.015 / 1k characters |
| Chat room | RealtimeKit Core SDK + `rtk-participants-audio` only | @cloudflare/realtimekit 2.0.4, realtimekit-ui 2.0.3 | Apache-2.0 (licence file in the GitHub repo; package.json has none) |
| Secrets | Cloudflare Secrets Store (prod), .env.local (local tooling only) | beta | D44; Worker reads only names in wrangler.jsonc `secrets.required` |
| Unit and property tests | Vitest (`unit` project, Node) + fast-check | 5.1.0 / 4.10.2 | MIT |
| Worker tests | @cloudflare/vitest-plugin (`worker` project, `remoteBindings: false`) | 1.6.0 | MIT; replaces deprecated @cloudflare/vitest-pool-workers (npm deprecation notice: renamed) |
| Lint | oxlint, all 36 jsx-a11y rules + react hooks rules | 1.91.0 | MIT; chosen over ESLint because eslint-plugin-jsx-a11y 6.10.2 supports ESLint up to 9 and ESLint 9 is marked unsupported on npm |
| 3D (phase 3 only) | React Three Fiber | v9 | MIT |
| Area lookup (phase 3 F1) | Generated TypeScript table (`src/shared/area-table.ts`, built by `scripts/geo/build-area-table.py`) | 2021 Census / 2024 Gazetteer | Statistics Canada 2021 Census FSA CBF (`lfsa000b21a_e.shp`, Open Government Licence - Canada) + US Census 2024 ZCTA Gazetteer (`2024_Gaz_zcta_national.txt`, US public domain); 520 Ontario FSAs + 1,802 California ZCTAs, $0 runtime cost |
| Node tooling | Node 24 via mise, pnpm | pnpm 11.20.0 | `mise exec node@24 -- pnpm ...` |

Repair note 2026-11-06: rows from "Text to speech" down were garbled by an earlier shell edit (copy kept in .trash/2026-11-06-adr001-before-table-repair/). Rows rebuilt from PRD01, spike 03 evidence and the prices in r01.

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
| Chrome DevTools MCP vs VoiceOver (D68) | Keep the MCP server off except for checks: its hidden Chrome stopped VoiceOver in the user's Chrome on the Mac |
| Idle WebSocket hibernation check (D37) | DONE: socket client 3.6 s active in 65 min; cancelled-upgrade 15 min awake object reproduced and fixed (D59); real Chrome 65 min run in evidence |
| AWS Nova Sonic / Omni accuracy + cost check | PENDING (after MVP) |

## Update 2026-11-05 (spec decisions, PRD01 D45-D47)

- Storage: per-user Durable Object SQLite for cart, allergies and conversation (30 days); catalog in Cloudflare D1; Neon later if needed.
- Connections: no Durable Object connection open more than 1 hour; the page closes it when the tab is hidden or the computer sleeps; the next visit resumes from SQLite.
- Chat room: one default room, at most 10 people, 20-minute limit on browser and server, transcript deleted after 1 day. Replaced 2026-11-09 by 4 neighborhood rooms of 5 people; the voice limit is the room's hour (PRD01 D90); the shared room log is deleted 1 day after the hour. Replaced 2026-11-23 by public rooms in 11 curated Toronto and San Francisco areas (no new public room within 10 km of an open one) plus private rooms (PRD01 D97, D98); still 5 people and 1 hour per room.
