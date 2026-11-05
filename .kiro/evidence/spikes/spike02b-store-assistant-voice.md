# Spike 02b: store assistant as a voice agent on Cloudflare

Status: PART DONE 2026-11-05. Text turns + CPU time measured inside Cloudflare. Spoken test (microphone, STT accuracy, end-to-end audio timing) waits on the user.
Deployed test Worker: https://vm-spike-store-assistant.phenomleads.workers.dev (spike only; delete after the spike).
Code: .spikes/store-assistant-voice/src/{server,client,assistant,catalog,smoke}.ts, index.html, wrangler.jsonc.

## What was built
- `StoreAssistant` Durable Object (one per shopper) using `withVoice` from `agents/voice` (agents 0.33.0): Flux STT (keyterms: Roma, cherry tomatoes, granola, oat beverage, oat milk) -> assistantTurn -> Aura-1 TTS.
- Model: gemma-4-26b, reasoning off, pre-search on; glm-4.7-flash fallback if gemma errors or returns no words (PRD01 D16).
- "Let me check." is the first sentence of every model turn, so speech starts while the model works (D27). Yes/no/option turns skip it (answered by code).
- Cart state in Agent state (Durable Object storage). After each turn the server sends a `va_state` custom message (cart, pending, what was heard, model, decision time).
- Browser: push-to-talk over VoiceClient mute: hold F 250 ms (D22) -> browser says "assistant on" -> unmute after that speech ends (D23) -> release mutes, which sends end_of_speech. Client silence timeout raised to 3 s so a pause mid-sentence does not end the turn early. Screen reader gets one status line ("Cart: ...") after each turn (D18).
- Routing: Hono app, `/agents/*` -> routeAgentRequest; static page from Workers assets.

## Results: text turns through the deployed Durable Object (src/smoke.ts)
8 scripts, 15 turns, including multi-turn flows: add -> yes -> read cart -> remove -> yes; "add tomatoes" -> "option two" -> yes; add oat milk -> no.

| Measure | Result |
|---------|--------|
| Correct behaviour | 15/15 (cart right after every turn; nothing changed without yes; bananas: "we do not carry") |
| Model decision time inside Cloudflare (10 model turns) | median 1,756 ms, p90 3,366 ms, max 3,366 ms (read cart) |
| Code-only turns (yes / no / option) | 0 ms decision, ~270-320 ms round trip from laptop |
| Fallback to glm | 0 times |
| CPU time per WebSocket message (wrangler tail, 23 events) | median 1 ms; model turns 24-41 ms |
| CPU time per HTTP request (16 events) | 2-23 ms |

Compared with spike 02a from the laptop (2.5-2.8 s average), the decision inside Cloudflare is faster (median 1.8 s). Below the 3 s target (D27) for 9 of 10 model turns; "What's in my cart?" took 3.4 s.

CPU cost: about 41 ms at most per turn, so CPU billing is negligible next to STT/TTS.

## Findings
1. The full human-in-the-loop flow works end to end over the real Agent protocol, with state kept in the Durable Object between turns.
2. Replies contain "per lb" and "0.50 off". Aura may read these oddly ("L B"). Possible fix: a `beforeSynthesize` hook that rewrites units and money for speech. Check in the spoken test before changing.
3. "What's in my cart?" is the slowest turn (3.4 s) even though the cart is already in the model's context. Candidate: answer it in code (like yes/no), no model call.
4. Cloudflare docs list `@cloudflare/voice` as deprecated; everything here imports from `agents/voice`.

## Still to do (needs the user)
Spoken test in Chrome: open the Worker URL, click Start, allow the microphone, hold F and say the same requests. Measures: what STT heard (accuracy), time from key release to first audio and to the answer, Aura pronunciation, push-to-talk via mute, VoiceOver status line.

## Addendum 2026-11-05: spoken test attempt 1 failed -> setup phase (PRD01 D30)

User report: F key worked, but the microphone was not enabled in Chrome, so nothing reached the assistant. The store page gave no explanation (VoiceClient errors were only logged to the console).

### Built
Page `/setup` (setup.html, src/setup.ts, src/setup-ui.ts, public/setup/*.svg), deployed to the spike Worker.
1. Chrome may use the microphone: `navigator.permissions.query({name: "microphone"})` + `getUserMedia`. Errors mapped to causes:
   - NotAllowedError with "Permission denied by system" -> macOS has not allowed Chrome (fix: System Settings > Privacy & Security > Microphone > Google Chrome; source: Apple support mchla1b1e1fe).
   - NotAllowedError and permission "denied" -> Chrome site block (fix: "View site information" left of the address, Microphone on; source: Google support 114662 and 2693767).
   - permission still "prompt" -> prompt was closed; NotFoundError -> no microphone; NotReadableError -> in use / hardware.
2. We can hear you: live level meter (Web Audio AnalyserNode); passes after 0.4 s of speech within 10 s; otherwise "silent" (mute switch, wrong input device).
3. You can hear us: spoken question, answer with Y / N.
- All guidance is spoken with browser speech (works without a microphone) and shown as numbered steps with an illustration. The page re-checks every 3 s (macOS changes do not fire the permission change event) and immediately on Chrome permission change.
- Store page gate: no setup pass in this tab, or permission not "granted", or startCall fails -> back to /setup with a reason. Permission withdrawn mid-session -> back to /setup.

### Not verified yet
- The real error text on this Mac (the "Technical details" box shows it): needs the user's run.
- The Chrome icon drawing is a generic illustration; Google's help page names the control "View site information" but the page text does not describe the icon's shape.
- Microphone choice: VoiceClient always opens the default microphone, so the setup page cannot let the shopper pick a device yet.

## Addendum 2026-11-05: spoken test attempt 2 - store page never opened the microphone

User report: the setup page's mic checks worked; the store page did not use the microphone (screenshot: Start greyed out, status "idle", cart empty, no turns).

### Root cause (read from agents/dist/voice/client.js, VoiceClient.startCall)
`startCall()` first checks `transport.connected`. If the WebSocket is not open yet it emits an `error` event ("Cannot start call: not connected. Call connect() first.") and returns. It does not throw and never calls getUserMedia. Our page called `connect()` and `startCall()` back to back on the Start click, so the call silently never started; the error was only logged to the console.

### Fix
- Connect on page load; enable Start only after `connectionchange` reports connected; check `client.error` after `startCall()`.
- Show every VoiceClient error on the page in a "Problem" box.
- F before the call has started now says "Press Enter first to start shopping".

### Added visibility (user request)
- Big stage line (also a polite live region): Connecting / Ready, hold F / Recording / Speech to text / Assistant deciding (LLM) / Speaking.
- Pipeline strip 1-4 with the active step marked by border, weight and an arrow (not colour alone).
- Microphone level bar while F is held; live interim transcript; connection state.
- Conversation panel: every "You:" and "Store assistant:" line from the transcript.

## Addendum 2026-11-05: spoken test attempt 3 - "Speech recognition connection was lost", F dead after first use

User report: first F press opened the mic; then "Problem: Speech recognition connection was lost", page stuck on "Turning your words into text", and later F presses never opened the mic.

### Evidence (Workers Observability query API, script vm-spike-store-assistant)
- Timeline relative to the error: call opened at -426 s; WebSocket close/message at -12/-11 s; at 0 s "Flux STT WebSocket closed unexpectedly" and "Speech recognition connection was lost" (stage `transcriber_runtime`); at +10 s "Flux STT WebSocket error".
- So the call (and its Flux STT socket) had been open about 7 minutes, mostly muted. The log does not include Flux's close reason, so "Flux closes an idle socket" is the most likely cause, not proven.
- After that the server ends the call (agents/dist/voice/index.js `_handleTranscriberFatal`, status idle). Our page still thought the call was open, so F only unmuted a dead call.

### Fix (user approved option 2: one call per F press)
- F (after the 250 ms hold) starts a call if none is open, in parallel with the spoken "assistant on" so startup is hidden; unmute after both finish.
- Release mutes as before. The call ends 20 s after the turn finishes (turnmetrics), so the reply can finish playing: `endCall()` stops playback (`_stopLocalCall`).
- Status "idle" or any error resets the page state, so the next F always starts a fresh call.
- Greeting moved from the server's onCallStart (would replay on every call) to browser speech on Start.
- New column "Call start ms" measures the startup cost of each new call.
- Setup page code is unchanged (verified with diff against a snapshot taken before this edit: .spikes/_snapshots/2026-11-05-before-ptt-fix/).

### Still to verify (user)
Hold F several times in a row, including after waiting more than 20 s; check "Call start ms" and that the mic opens every time.

## Addendum 2026-11-05: attempt 4 - reply cut off, second request lost

User report: first turn worked (heard "Tomatoes available.", gemma reply, completed) but the reply audio was cut off with "Speech recognition connection was lost"; the second request recorded but the page never showed processing or output.

Timings from turn 1: call start 578 ms, release to first audio 659 ms, decision 1,882 ms, server final transcript to first audio 432 ms, server total 4,603 ms.

### Evidence (Workers Observability, results/obs-attempt4.json)
Both failures follow the same pattern: last audio frame from the browser, then exactly 5.0 s later "Flux STT WebSocket closed unexpectedly" -> "Speech recognition connection was lost".
- 146.7 s last audio message -> 151.7 s lost
- 258.1 s last audio message -> 263.1 s lost

Conclusion: Flux closes its socket about 5 s after audio stops arriving. Muting stops all audio (VoiceClient sends nothing while muted), so push-to-talk via mute kills the speech-to-text session 5 s after F is released. The server then ends the call, and ending the call stops playback, which cut off the reply. The earlier "idle for 7 minutes" explanation (attempt 3) was wrong: the cause is 5 s without audio. This is a platform behaviour, not a UI bug.

### Proposed fix (not applied, waiting for user)
Keep sending audio while the call is open: real microphone audio while F is held, silent frames (zeros) otherwise, through a custom VoiceAudioInput instead of mute. Silence after release also gives Flux a natural end of the utterance. Cost: speech-to-text bills while the call is open; with the call closing 20 s after the turn, about $0.0026 extra per turn.

## Addendum 2026-11-05: fix 3 applied - silence instead of mute, plus cost caps

User approved the silence fix and asked for safe limits so calls can never stay open forever.

### Built
- src/ptt-input.ts `PushToTalkInput` (implements VoiceAudioInput): always sends 16 kHz PCM while a call is open; real mic audio while F is held, zeros otherwise; reports level 0 when not held (no false speech or interrupt detection). Release sends `end_of_speech` explicitly. VoiceClient mute is no longer used.
- Cost caps (D33). Browser: max hold 30 s; call ends 15 s after release if no turn returns, 20 s after a turn, at 120 s whatever happens, and immediately when the tab is hidden. Server (authoritative): `forceEndCall` 150 s after call start, timer cleared on call end.

### Evidence (src/keepalive.ts against the deployed Worker, no browser)
| Test | Result |
|------|--------|
| Call open, no audio sent | listening at 2.0 s -> "Speech recognition connection was lost" at 7.0 s (5.0 s, reproduces the bug) |
| Call open, silence (100 ms zero frames) sent | listening at 2.0 s, no STT error for 150 s; status idle at 151.8 s = server cap fired |
Logs: results/keepalive-silence.log.

### Still to verify (user, browser)
Repeated F presses with a real reply playing to the end; whether "Tomatoes available." was a mishearing.

## Addendum 2026-11-05: fix 4 - the F key decides when a request ends (D36), speech-friendly words (D35)

User report (attempt 5): works, but the request is cut off at a pause while F is still held (Flux's own end-of-turn detection). Seniors may pause 5-10 s mid-request. Also "lb" read as letters.

Cause: Flux decides end of turn itself; the library's server ignores `end_of_speech` (agents/dist/voice/index.js: `case "end_of_speech": break;`).

### Built (old behaviour kept)
- Snapshot before editing: .spikes/_snapshots/2026-11-05-before-hold-to-talk/.
- Two modes. Default "hold": page sends `ptt_mode`/`ptt_down`/`ptt_up`; server `afterTranscribe` collects each Flux sentence while F is held and returns null (no turn); on release waits up to 1.5 s (300 ms after the last sentence) and sends `va_utterance` with the joined text; page submits it with `sendText()` (spoken reply). `?ptt=flux` keeps the previous Flux-decides behaviour.
- `beforeSynthesize` -> src/speech.ts `speakable()`: "$3.49 per lb" -> "3 dollars and 49 cents a pound", "$0.50" -> "50 cents", "1.89 L" -> "1.89 litres", "500 g" -> "500 grams". Screen text unchanged.
- Page ignores turnmetrics from collected (skipped) sentences.

### Evidence (src/holdtest.ts: macOS `say` speech, 16 kHz PCM paced in 100 ms frames, against the deployed Worker)
Scenario: "I'd like" (5 s pause) "two tomatoes" (10 s pause) "please", F held 17.5 s.
| Mode | Turns | What the assistant got |
|------|-------|------------------------|
| hold | 1 | "I'd like. Two tomatoes. Please." (joined text 1.1 s after release) |
| flux (old) | 3 | "I'd like" / "Two tomatoes." / "Please." |

### Timeout concern (user)
Audio is never sent as one long file: the browser streams 100 ms frames over the WebSocket. Durable Objects reset the 30 s CPU budget on every incoming WebSocket message (ext-docs/.../durable-objects/platform/limits.mdx), and measured CPU per message is 1-41 ms. The longest hold is capped at 30 s and a call at 150 s (D33). The cost of hold mode is latency: up to ~1.5 s extra after release (measured 1.1 s).
