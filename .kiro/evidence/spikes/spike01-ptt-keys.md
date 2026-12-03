# Spike 01: hold-to-talk keys (F = store assistant, J = friends) with VoiceOver in Chrome

Status: DONE 2026-11-04. Verdict: PASS. Code: .spikes/ptt-keys/ (gitignored, kept for reuse).
Decisions tested: PRD01 D7 (F/J keys), D18 (screen reader silent while talking, one status line after).

## Hypotheses and results
| # | Hypothesis | Result | Evidence |
|---|-----------|--------|----------|
| H1 | VoiceOver on, Quick Nav off: F/J keydown + keyup reach the page | CONFIRMED | User observation (condition 2) + log |
| H2 | Quick Nav on: VoiceOver captures F/J | REJECTED. Keys still reached the page and lamps/speech worked | User observation (condition 3) |
| H3 | role="application" needed to get keys back | NOT NEEDED. Works with and without it | Log: `zone role = application` at 04:30:27, F/J pairs after it behave the same as before |
| H4 | Typing F/J in a text field never opens a channel | CONFIRMED | Log 04:28:58-04:29:00: four keydown/keyup on target=search, no "released" line (no channel opened) |

## Other findings from the log
- Auto-repeat: macOS sends `repeat=true` keydowns about every 83 ms after a 500 ms delay. The page ignored them correctly (one channel open per hold).
- Hold lengths seen: 106 ms to 2,854 ms. Very short taps (106-179 ms) opened and closed a channel. In the real app a tap this short is likely accidental (open question: minimum hold).
- Spoken "store assistant on" plays while the shopper is about to talk. In the real app our own speech would be picked up by the microphone (open question: earcon instead of speech).
- Every key event had target=BODY: the dashed key zone was never focused. Keys work page-wide, which is what we want.

## Gaps (honest limits)
- The results table stayed empty ("Record this condition" was not clicked), and the log does not record the VoiceOver / Quick Nav checkboxes. Conditions 2-4 rest on the user's observation, not on logged data.
- Tested on one Mac, one Chrome version, US keyboard.
- Fix for reuse: log the condition state on every line.

## Verdict
Keep F = store assistant, J = friends (D7 CLOSED). No role="application" needed. Page-level capture-phase listeners, ignore auto-repeat, release on blur.
