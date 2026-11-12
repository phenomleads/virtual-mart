// Setup_Page logic (Requirement 2, 3). Two steps (user, 2026-11-06):
//   1) Chrome may use the microphone.
//   2) The shopper records their voice (Start recording / Stop recording, their control), plays it back
//      and confirms they heard it. Hearing the playback also proves the speakers work, so there is no
//      separate speaker step.
// Nothing starts on its own: every step waits for the shopper's button. Kept outside React so timers,
// microphone and speech have one owner and are released in dispose().
import { TimerRegistry } from "../../shared/timers";
import { say, stopSpeaking } from "../speech";
import { detectPlatform, fixFor, meter, micPermission, requestMic, type Fix, type Platform } from "./mic-check";
import { setupPass } from "./setup-pass";

export type SetupStep = "mic" | "hear";
/** ready: waiting for Start recording; recording; review: recording kept; playing: playback running. */
export type HearPhase = "ready" | "recording" | "review" | "playing";
export type CheckState = "wait" | "pass" | "fail";
export type SetupSnapshot = {
  step: SetupStep;
  hearPhase: HearPhase;
  /** the recording was played to the end at least once */
  played: boolean;
  checks: Record<"mic" | "hear", CheckState>;
  fix: Fix | null;
  level: number;
};

const MAX_RECORDING_MS = 15_000; // safety cap if the shopper never chooses Stop recording
const RETRY_MS = 3_000; // re-check the microphone while the shopper fixes a setting elsewhere
// 10 minutes of automatic re-checks (200 x 3 s), then the shopper presses Check again (cost-auditor, 2026-11-09).
const MAX_MIC_RETRIES = 200;
const LOUD_MS = 400; // Requirement 3.2: at least this much speech counts as "heard"
const LOUD_LEVEL = 0.08;

export class SetupFlow {
  readonly platform: Platform = detectPlatform();
  #snap: SetupSnapshot = { step: "mic", hearPhase: "ready", played: false, checks: { mic: "wait", hear: "wait" }, fix: null, level: 0 };
  readonly #listeners = new Set<() => void>();
  readonly #timers = new TimerRegistry();
  #stream: MediaStream | null = null;
  #stopMeter: (() => void) | null = null;
  #recorder: MediaRecorder | null = null;
  /** The recorder whose "stop" should keep its recording (null when the recording is discarded). */
  #keep: MediaRecorder | null = null;
  #loudMs = 0;
  #playback: HTMLAudioElement | null = null;
  #recordingUrl: string | null = null;
  #disposed = false;
  /** Automatic microphone re-checks in the current series (MAX_MIC_RETRIES). */
  #retries = 0;

  subscribe = (fn: () => void): (() => void) => {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  };
  getSnapshot = (): SetupSnapshot => this.#snap;

  async begin(): Promise<void> {
    setupPass.clear(); // the store needs a pass from this visit
    const allowed = (await micPermission()) === "granted";
    void say(
      allowed
        ? "Before you shop, let's check your microphone. Choose Start the microphone check."
        : "Before you shop, let's check your microphone. Choose Start the microphone check, then choose Allow while visiting the site.",
    );
  }

  /** `auto`: started by the retry timer; a button press starts a new series of retries. */
  async checkMic(auto = false): Promise<void> {
    if (!auto) this.#retries = 0;
    this.#timers.clear("retry");
    const result = await requestMic();
    if (this.#disposed) {
      if (result.ok) for (const t of result.stream.getTracks()) t.stop();
      return;
    }
    if (!result.ok) {
      this.#mark("mic", "fail");
      this.#showFix(fixFor(result.problem, this.platform));
      // cost-cap: one-shot, RETRY_MS each, at most MAX_MIC_RETRIES in a row; the button starts a new series
      if (result.problem !== "dismissed" && this.#retries < MAX_MIC_RETRIES) {
        this.#retries += 1;
        this.#timers.once("retry", RETRY_MS, () => void this.checkMic(true));
      }
      return;
    }
    this.#stream = result.stream;
    this.#mark("mic", "pass");
    this.#update({ step: "hear", hearPhase: "ready", fix: null });
    void say("Good. Choose Start recording, say Hello Virtual Mart, then choose Stop recording.");
  }

  /** "Start recording" button. Nothing is spoken while recording, so our own voice is not recorded. */
  startRecording(): void {
    const stream = this.#stream;
    if (this.#snap.step !== "hear" || this.#snap.hearPhase === "recording" || !stream) return;
    stopSpeaking();
    this.#stopPlayback();
    this.#discardRecording();
    this.#mark("hear", "wait");
    this.#update({ hearPhase: "recording", played: false, fix: null, level: 0 });

    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream);
    this.#recorder = recorder;
    this.#loudMs = 0;
    recorder.addEventListener("dataavailable", (e) => chunks.push(e.data));
    recorder.addEventListener("stop", () => {
      if (this.#keep !== recorder || this.#disposed) return;
      this.#keep = null;
      this.#recordingUrl = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
      this.#update({ hearPhase: "review", played: false });
      void say("Choose Play my recording to hear yourself.");
    });
    recorder.start();

    let last = performance.now();
    this.#stopMeter = meter(stream, (level) => {
      const now = performance.now();
      if (level > LOUD_LEVEL) this.#loudMs += now - last;
      last = now;
      this.#update({ level });
    });
    // cost-cap: MAX_RECORDING_MS, one-shot; cleared by stopRecording
    this.#timers.once("max-recording", MAX_RECORDING_MS, () => this.stopRecording());
  }

  /** "Stop recording" button (or the safety cap). */
  stopRecording(): void {
    const recorder = this.#recorder;
    if (this.#snap.hearPhase !== "recording" || !recorder) return;
    this.#timers.clear("max-recording");
    this.#stopMeter?.();
    this.#stopMeter = null;
    this.#recorder = null;
    const heard = this.#loudMs >= LOUD_MS;
    this.#keep = heard ? recorder : null;
    if (recorder.state === "recording") recorder.stop();
    this.#update({ level: 0 });
    if (!heard) {
      // Requirement 3.3: not enough speech reached the microphone.
      this.#mark("hear", "fail");
      this.#update({ hearPhase: "ready" });
      this.#showFix(fixFor("silent", this.platform));
    }
  }

  /** "Play my recording" button. */
  replay(): void {
    if (this.#snap.step !== "hear" || this.#snap.hearPhase !== "review" || !this.#recordingUrl) return;
    void this.#play(this.#recordingUrl);
  }

  /**
   * "I heard my voice: enter the store". Allowed only after one full playback, which proves both the
   * microphone and the speakers. Returns true when setup passed.
   */
  confirmHeard(): boolean {
    if (this.#snap.step !== "hear" || this.#snap.hearPhase !== "review" || !this.#snap.played) return false;
    stopSpeaking();
    this.#mark("hear", "pass");
    this.#releaseMic(); // the store page opens its own microphone
    setupPass.record();
    return true;
  }

  dispose(): void {
    this.#disposed = true;
    this.#timers.clearAll();
    this.#stopPlayback();
    this.#releaseMic();
    this.#listeners.clear();
  }

  async #play(url: string): Promise<void> {
    stopSpeaking();
    this.#stopPlayback();
    this.#update({ hearPhase: "playing" });
    const audio = new Audio(url);
    this.#playback = audio;
    const ended = await new Promise<boolean>((resolve) => {
      audio.addEventListener("ended", () => resolve(true), { once: true });
      audio.addEventListener("error", () => resolve(false), { once: true });
      audio.play().catch(() => resolve(false));
    });
    if (this.#playback !== audio || this.#disposed) return;
    this.#playback = null;
    this.#update({ hearPhase: "review", played: this.#snap.played || ended });
    if (ended) void say("If you heard your voice, choose I heard my voice. If not, choose Record again.");
    else this.#showFix({ title: "Your recording did not play", steps: ["Turn the volume up.", this.platform === "mac" ? "Apple menu, System Settings, Sound, Output: pick your headphones or speakers." : "Settings, System, Sound, Output: pick your headphones or speakers.", "Choose Play my recording again."], spoken: "Your recording did not play. Turn the volume up, check your speakers, then choose Play my recording again." });
  }

  #stopPlayback(): void {
    if (!this.#playback) return;
    this.#playback.pause();
    this.#playback = null;
  }

  #discardRecording(): void {
    if (this.#recordingUrl) URL.revokeObjectURL(this.#recordingUrl);
    this.#recordingUrl = null;
  }

  #releaseMic(): void {
    this.#timers.clear("max-recording");
    this.#stopMeter?.();
    this.#stopMeter = null;
    const r = this.#recorder;
    this.#recorder = null;
    this.#keep = null;
    if (r?.state === "recording") r.stop();
    for (const t of this.#stream?.getTracks() ?? []) t.stop();
    this.#stream = null;
    this.#discardRecording();
  }

  #showFix(fix: Fix): void {
    this.#update({ fix });
    if (fix.spoken) void say(fix.spoken, 0.95);
  }

  #mark(check: "mic" | "hear", state: CheckState): void {
    this.#update({ checks: { ...this.#snap.checks, [check]: state } });
  }

  #update(patch: Partial<SetupSnapshot>): void {
    if (this.#disposed) return;
    this.#snap = { ...this.#snap, ...patch };
    for (const fn of this.#listeners) fn();
  }
}
