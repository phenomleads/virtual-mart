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
