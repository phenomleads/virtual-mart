# Spike 03: friends voice room on RealtimeKit (hold J)

Status: DONE 2026-11-05. Verdict: PASS (two laptops).
Code: .spikes/friends-room/ (gitignored): src/mint.ts, src/room.ts, room.html. Served locally by Vite on http://localhost:5174 (localhost is a secure context, so the microphone works without deploying).
Decisions: PRD01 D38 (RealtimeKit + Core SDK), D39 (J behaviour), D37 (cost safety).

## Setup done (Cloudflare API, account token from .env.local)
| Step | Result |
|------|--------|
| Token can use RealtimeKit (GET /realtime/kit/apps) | success, no apps before |
| Create app `vm-spike-friends-room` | id 887b1f09-80d2-4665-8fdc-727d19a6367c |
| Default presets on an API-created app | 9 presets (group_call_*, webinar_*, livestream_*, recorder, livestreamer); none voice-only |
| Create voice preset `vm_voice_friend`: copy of group_call_participant with view_type AUDIO_ROOM, 0 video, 0 screenshare | accepted (the API docs list only 4 view types; AUDIO_ROOM comes from the SDK's RTKMeta docs) |
| Meeting + participants Margaret and Ruth | created by src/mint.ts; join links in .spikes/friends-room/results-links.txt |

## SDK facts (read from @cloudflare/realtimekit 2.0.4 types)
- Package: published by Cloudflare's npm service accounts; LICENSE.txt is Apache-2.0 (package.json has no license field).
- `RealtimeKitClient.init({ authToken, defaults: { audio, video } })`, then `join()` / `leave()`.
- Mic: `self.enableAudio()` / `self.disableAudio()`. Others: `participants.joined` (`toArray()`, events `participantJoined`, `participantLeft`, `audioUpdate`), each with `audioTrack`.
- CORRECTED in attempt 2: the Core SDK does not play remote audio; the official `rtk-participants-audio` component does. To "hear nothing" when J is up, the page sets each remote `audioTrack.enabled = false`, which plays silence whatever the player.

## Hypotheses to test
- H1: Two windows can join the same voice room.
- H2: Holding J in window A lets B hear A only while B also holds J; with J released, nothing is heard.
- H3: Mic-on delay after J (logged) is short enough (target under 0.5 s after the "friends on" cue).
- H4: Leaving (page close, caps) ends billing: participant count drops in the meeting.

## Results
### Attempt 1 (2026-11-05, two incognito windows, one laptop): no audio heard
Margaret's log: init 3,148 ms, join 1,999 ms, meeting type AUDIO_ROOM; "Ruth joined"; "Ruth mic on/off" several times; first J mic-on 3,540 ms (first microphone open), later 0-3 ms; "J up (window blur)".
- H1 PASS: both windows joined the same voice room; mic on/off events reached the other side.
- H2 NOT TESTABLE this way: only the focused window receives keys, so the listener can never hold J while the talker does. By D39 the listener hears nothing. The log shows switching windows released J (blur).
- H3: mic on in 0-3 ms after the cue once the microphone has been opened once; the first open took 3.5 s.
Change: spike-only `&listen=always` link flag so one window hears without J (product rule D39 unchanged).

### Attempt 2 (Ruth with `&listen=always`, headphones): still no audio
Ruth's log: init 1,972 ms, join 1,652 ms, AUDIO_ROOM; "Margaret mic on/off" events arrived; mic on after 1,516 ms; error `[ERR1100] {Self} Internal exception Unsupported concurrent calls on method: meeting.self.disableAudio` (J released while enableAudio was still running).
Causes found:
1. **No playback**: the Core SDK does not play remote audio by itself. Cloudflare's docs: without `rtk-participants-audio` "you won't hear other participants" (humans/ui-kit/build-your-own-ui.mdx). My earlier note that the SDK plays audio itself was wrong.
2. **Overlapping mic calls**: the SDK rejects enable/disable while the other is running.
Fixes: use only the official `rtk-participants-audio` component from `@cloudflare/realtimekit-ui` 2.0.3 (GitHub repo cloudflare/realtimekit-ui, Apache-2.0; npm package itself has no license file); mic changes queued one at a time, each moving the mic to the current J state.
Deployed as static assets only (no Worker script, no secrets, no Durable Object): https://vm-spike-friends-room.phenomleads.workers.dev/room. Two links with fresh join tokens in .spikes/friends-room/results-links.txt.

### Attempt 3 (two laptops, public links): PASS
User confirmed (2026-11-05): audio worked between two laptops.
- H1 PASS (same room), H2 PASS (heard each other while holding J), H3: mic on 0-3 ms after the first open (first open 1.5-3.5 s), H4 (billing stops on leave): not measured; phase 1 task.

## Verdict
RealtimeKit Core SDK + the single official `rtk-participants-audio` component works for hold-J friends voice. Carry into phase 1: queued mic calls, remote-track gate, browser caps, plus a server-side room cap, least-privilege token minting in the Worker, and transcription (D40).
