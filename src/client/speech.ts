// Browser speech for short cues and setup guidance (no microphone needed). The only module that uses
// speechSynthesis (vm-voice-a11y VA-3). Every line goes through the Speech_Rewriter (Requirement 7.7).
//
// Chrome behaviours this handles (found 2026-11-06):
// - speak() straight after cancel(), while something is still speaking, can be dropped silently. Leaving
//   setup while "All set" was still playing lost the store's opening message. So when something is
//   speaking we cancel it and start the new line a moment later.
// - the "end" event can be lost when the utterance is garbage collected: keep a strong reference, and
//   finish after a time cap based on the text length.
// - speech is refused ("not-allowed") until the shopper has clicked or pressed a key on the page; callers
//   get "blocked" so they can ask for that gesture.
import { rewriteForSpeech } from "../shared/speech-rewriter";
import { TimerRegistry } from "../shared/timers";

export type SpeechOutcome = "spoken" | "blocked" | "failed";

const MS_PER_CHAR = 90; // about 11 characters a second at rate 1, with margin
const MIN_CAP_MS = 2_000;
const AFTER_CANCEL_MS = 120; // gap between cancel() and the next speak()
const timers = new TimerRegistry();
let current: { utterance: SpeechSynthesisUtterance; done: (o: SpeechOutcome) => void } | null = null;

/** Speaks text; resolves when it finished, failed, was replaced, or ran past its time cap. */
export function say(text: string, rate = 1): Promise<SpeechOutcome> {
  finishCurrent("failed");
  const busy = speechSynthesis.speaking || speechSynthesis.pending;
  if (busy) speechSynthesis.cancel();
  const spoken = rewriteForSpeech(text);
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.rate = rate;
    const done = (outcome: SpeechOutcome) => {
      if (current?.utterance !== utterance) return;
      current = null;
      timers.clear("speech-cap");
      timers.clear("speech-start");
      resolve(outcome);
    };
    current = { utterance, done }; // strong reference: keeps "end" from being lost
    utterance.addEventListener("end", () => done("spoken"));
    utterance.addEventListener("error", (e) => {
      if (e.error !== "interrupted" && e.error !== "canceled") console.warn(`speech failed: ${e.error}`);
      done(e.error === "not-allowed" ? "blocked" : "failed");
    });
    const begin = () => {
      speechSynthesis.resume(); // Chrome can be left paused
      speechSynthesis.speak(utterance);
      timers.once("speech-cap", Math.max(MIN_CAP_MS, (spoken.length * MS_PER_CHAR) / rate), () => done("spoken"));
    };
    if (busy) timers.once("speech-start", AFTER_CANCEL_MS, begin);
    else begin();
  });
}

export function stopSpeaking(): void {
  finishCurrent("failed");
  timers.clear("speech-start");
  speechSynthesis.cancel();
}

function finishCurrent(outcome: SpeechOutcome): void {
  current?.done(outcome);
}
