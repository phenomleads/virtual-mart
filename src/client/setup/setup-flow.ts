// Setup_Page logic (Requirement 2, 3): 1) Chrome may use the microphone, 2) we can hear the shopper,
// 3) the shopper can hear us. Every step is spoken as well as shown. Kept outside React so timers,
// microphone and speech have one owner and are released in dispose().
//
// Step 2 (user, 2026-11-06): record what the shopper says until they stop talking, play it back, then
// wait for the shopper to continue. Never jump to step 3 on its own.
import { TimerRegistry } from "../../shared/timers";
import { say, stopSpeaking } from "../speech";
import { detectPlatform, fixFor, meter, micPermission, requestMic, type Fix, type Platform } from "./mic-check";
import { setupPass } from "./setup-pass";

export type SetupStep = "mic" | "hear" | "speaker" | "done";
/** Step 2 phases: listening (recording), review (recording kept; the shopper plays it and decides), playing. */
export type HearPhase = "listening" | "playing" | "review";
export type CheckState = "wait" | "pass" | "fail";
export type SetupSnapshot = { step: SetupStep; hearPhase: HearPhase; /** the recording was played to the end */ played: boolean; checks: Record<"mic" | "hear" | "speaker", CheckState>; fix: Fix | null; level: number };

const HEAR_TIMEOUT_MS = 10_000; // Requirement 3.3: no speech within 10 s
const MAX_RECORDING_MS = 8_000; // stop recording after this much time from the first speech
const END_SILENCE_MS = 1_200; // the shopper has stopped talking
const SPEAKER_TIMEOUT_MS = 10_000; // Q18
const RETRY_MS = 3_000; // re-check while the shopper fixes a setting elsewhere
const LOUD_MS = 400; // Requirement 3.2: this much speech counts as "heard"
const LOUD_LEVEL = 0.08;

export class SetupFlow {
  readonly platform: Platform = detectPlatform();
  #snap: SetupSnapshot = { step: "mic", hearPhase: "listening", played: false, checks: { mic: "wait", hear: "wait", speaker: "wait" }, fix: null, level: 0 };
  readonly #listeners = new Set<() => void>();
  readonly #timers = new TimerRegistry();
  #stream: MediaStream | null = null;
  #stopMeter: (() => void) | null = null;
  #recorder: MediaRecorder | null = null;
  /** The recording whose "stop" should start playback (set only when the shopper finished talking). */
  #toPlay: MediaRecorder | null = null;
  #playback: HTMLAudioElement | null = null;
  #recordingUrl: string | null = null;
  #disposed = false;

  subscribe = (fn: () => void): (() => void) => {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  };
  getSnapshot = (): SetupSnapshot => this.#snap;

  /**
   * Every visit starts at step 1 and waits for the shopper (user, 2026-11-06): no step runs on its own,
   * even when Chrome already allows the microphone.
   */
  async begin(): Promise<void> {
    setupPass.clear(); // an earlier pass does not count: the store needs a pass from this visit
    const allowed = (await micPermission()) === "granted";
    void say(
      allowed
        ? "Before you shop, let's check your microphone and speakers. Choose Start the microphone check."
        : "Before you shop, let's check your microphone. Choose Start the microphone check, then choose Allow while visiting the site.",
    );
  }

  async checkMic(): Promise<void> {
    this.#timers.clear("retry");
    const result = await requestMic();
    if (this.#disposed) {
      if (result.ok) for (const t of result.stream.getTracks()) t.stop();
      return;
    }
    if (!result.ok) {
      this.#mark("mic", "fail");
      this.#showFix(fixFor(result.problem, this.platform));
      // Keep checking: the shopper may fix it in Chrome or in system settings without coming back.
      if (result.problem !== "dismissed") this.#timers.once("retry", RETRY_MS, () => void this.checkMic());
      return;
    }
    this.#stream = result.stream;
    this.#mark("mic", "pass");
    await this.checkHearing();
  }

  /** Step 2: record until the shopper stops talking, then play the recording back. */
  async checkHearing(): Promise<void> {
    const stream = this.#stream;
    if (!stream) return this.checkMic();
    this.#stopListening();
    this.#stopPlayback();
    this.#mark("hear", "wait");
    this.#update({ step: "hear", hearPhase: "listening", played: false, fix: null, level: 0 });
    await say("Good. Now say: Hello Virtual Mart. I will play it back to you.");
    if (this.#disposed || this.#snap.step !== "hear") return;

    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream);
    this.#recorder = recorder;
    recorder.addEventListener("dataavailable", (e) => chunks.push(e.data));
    recorder.addEventListener("stop", () => {
      if (this.#recorder === recorder) this.#recorder = null;
      if (this.#toPlay !== recorder || this.#disposed || this.#snap.step !== "hear") return;
      this.#toPlay = null;
      void this.#playBack(new Blob(chunks, { type: recorder.mimeType }));
    });
    recorder.start();

    let loudMs = 0;
    let quietMs = 0;
    let last = performance.now();
    this.#stopMeter = meter(stream, (level) => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      if (level > LOUD_LEVEL) {
        loudMs += dt;
        quietMs = 0;
      } else {
        quietMs += dt;
      }
      this.#update({ level });
      if (loudMs > LOUD_MS && !this.#timers.has("max-recording")) {
        // Speech heard (3.2): cancel the 10 s "no speech" timer; stop by silence or this cap.
        this.#timers.clear("hear");
        this.#timers.once("max-recording", MAX_RECORDING_MS, () => this.#finishRecording());
      }
      if (loudMs > LOUD_MS && quietMs > END_SILENCE_MS) this.#finishRecording();
    });
    this.#timers.once("hear", HEAR_TIMEOUT_MS, () => {
      this.#stopListening();
      this.#mark("hear", "fail");
      this.#showFix(fixFor("silent", this.platform));
    });
  }

  /** "Play my recording" button. */
  replay(): void {
    if (this.#snap.step !== "hear" || this.#snap.hearPhase !== "review" || !this.#recordingUrl) return;
    void this.#play(this.#recordingUrl);
  }

  /** "I heard it" button: only after the recording has been played to the end (user, 2026-11-06). */
  continueToSpeakers(): void {
    if (this.#snap.step !== "hear" || this.#snap.hearPhase !== "review" || !this.#snap.played) return;
    this.#releaseMic(); // the store page opens its own microphone
    this.#mark("hear", "pass");
    void this.checkSpeakers();
  }

  async checkSpeakers(): Promise<void> {
    this.#update({ step: "speaker" });
    await say("Can you hear me? If you can, choose Yes or press Y. If not, choose No or press N.");
    this.#timers.once("speaker", SPEAKER_TIMEOUT_MS, () => this.answerSpeakers(false));
  }

  answerSpeakers(heard: boolean): void {
    if (this.#snap.step !== "speaker") return;
    this.#timers.clear("speaker");
    if (!heard) {
      this.#mark("speaker", "fail");
      const output = this.platform === "mac" ? "Apple menu, System Settings, Sound, Output: pick your headphones or speakers." : "Settings, System, Sound, Output: pick your headphones or speakers.";
      this.#update({ fix: { title: "Check your speakers or headphones", steps: ["Turn the volume up.", output, "Then choose Yes if you hear the voice."], spoken: "" } });
      void this.checkSpeakers(); // plays the question again
      return;
    }
    this.#mark("speaker", "pass");
    this.#update({ step: "done", fix: null });
    setupPass.record();
    void say("All set. Choose Enter the store.");
  }

  dispose(): void {
    this.#disposed = true;
    this.#timers.clearAll();
    this.#stopPlayback();
    this.#releaseMic();
    this.#listeners.clear();
  }

  #finishRecording(): void {
    this.#timers.clear("max-recording");
    this.#stopMeter?.();
    this.#stopMeter = null;
    this.#update({ level: 0 });
    // The recorder's "stop" event keeps the recording for the shopper to play.
    const r = this.#recorder;
    if (r?.state !== "recording") return;
    this.#toPlay = r;
    r.stop();
  }

  /** Recording finished: keep it and let the shopper choose to play it (no automatic playback). */
  async #playBack(recording: Blob): Promise<void> {
    if (this.#recordingUrl) URL.revokeObjectURL(this.#recordingUrl);
    this.#recordingUrl = URL.createObjectURL(recording);
    this.#update({ hearPhase: "review", played: false });
    void say("Thank you. Choose Play my recording to hear yourself.");
  }

  async #play(url: string): Promise<void> {
    stopSpeaking();
    this.#stopPlayback();
    this.#update({ hearPhase: "playing" });
    const audio = new Audio(url);
    this.#playback = audio;
    await new Promise<void>((resolve) => {
      audio.addEventListener("ended", () => resolve(), { once: true });
      audio.addEventListener("error", () => resolve(), { once: true });
      audio.play().catch(() => resolve());
    });
    if (this.#playback !== audio || this.#disposed) return;
    this.#playback = null;
    this.#update({ hearPhase: "review", played: true });
    void say("If you heard your voice, choose I heard it. If not, choose Record again.");
  }

  #stopPlayback(): void {
    if (!this.#playback) return;
    this.#playback.pause();
    this.#playback = null;
  }

  #stopListening(): void {
    this.#timers.clear("hear");
    this.#timers.clear("max-recording");
    this.#stopMeter?.();
    this.#stopMeter = null;
    const r = this.#recorder;
    this.#recorder = null;
    this.#toPlay = null; // a cancelled recording never plays back
    if (r?.state === "recording") r.stop();
  }

  #releaseMic(): void {
    this.#stopListening();
    for (const t of this.#stream?.getTracks() ?? []) t.stop();
    this.#stream = null;
    if (this.#recordingUrl) URL.revokeObjectURL(this.#recordingUrl);
    this.#recordingUrl = null;
  }

  #showFix(fix: Fix): void {
    this.#update({ fix });
    void say(fix.spoken, 0.95);
  }

  #mark(check: "mic" | "hear" | "speaker", state: CheckState): void {
    this.#update({ checks: { ...this.#snap.checks, [check]: state } });
  }

  #update(patch: Partial<SetupSnapshot>): void {
    if (this.#disposed) return;
    this.#snap = { ...this.#snap, ...patch };
    for (const fn of this.#listeners) fn();
  }
}
