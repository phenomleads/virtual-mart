// Browser speech for short cues and setup guidance (no microphone needed). The only module that uses
// speechSynthesis (vm-voice-a11y VA-3). Every line goes through the Speech_Rewriter (Requirement 7.7).
//
// say() must always resolve, because callers wait for it before opening the microphone. Chrome can drop
// the "end" event when the utterance object is garbage collected, which froze setup step 2 on
// 2026-11-06. So: keep a strong reference to the utterance while it speaks, and resolve after a time cap
// based on the text length even if no event arrives.
import { rewriteForSpeech } from "../shared/speech-rewriter";
import { TimerRegistry } from "../shared/timers";

const MS_PER_CHAR = 90; // about 11 characters a second at rate 1, with margin
const MIN_CAP_MS = 2_000;
const timers = new TimerRegistry();
let current: { utterance: SpeechSynthesisUtterance; done: () => void } | null = null;

/** Speaks text and resolves when it has finished, failed, been replaced, or run past its time cap. */
export function say(text: string, rate = 1): Promise<void> {
  finishCurrent();
  speechSynthesis.cancel();
  const spoken = rewriteForSpeech(text);
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.rate = rate;
    const done = () => {
      if (current?.utterance !== utterance) return;
      current = null;
      timers.clear("speech-cap");
      resolve();
    };
    current = { utterance, done }; // strong reference: keeps "end" from being lost
    utterance.addEventListener("end", done);
    utterance.addEventListener("error", done);
    timers.once("speech-cap", Math.max(MIN_CAP_MS, (spoken.length * MS_PER_CHAR) / rate), done);
    speechSynthesis.speak(utterance);
  });
}

export function stopSpeaking(): void {
  finishCurrent();
  speechSynthesis.cancel();
}

function finishCurrent(): void {
  current?.done();
}
