// Microphone input for the SDK's VoiceClient (implements VoiceAudioInput). Speech-to-text closes 5 s after
// audio stops and the SDK's mute stops all audio (spike 02b), so this input always sends 16 kHz PCM while a
// call is open: the real microphone while `talking`, digital silence otherwise. It reports level 0 while
// not talking, so room noise never triggers the SDK's speech or interrupt detection.
import type { VoiceAudioInput } from "agents/voice/client";
import { CHOSEN_MIC_MISSING_TEXT, chooseMic, chosenMic } from "./mic-device";
import workletUrl from "./ptt-capture.worklet.ts?worker&url";

function toPcm16(samples: Float32Array, silent: boolean): ArrayBuffer {
  const out = new ArrayBuffer(samples.length * 2); // zero-filled = silence
  if (silent) return out;
  const view = new DataView(out);
  samples.forEach((v, i) => {
    const s = Math.max(-1, Math.min(1, v));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  });
  return out;
}

export class PushToTalkInput implements VoiceAudioInput {
  onAudioLevel: ((rms: number) => void) | null = null;
  onAudioData: ((pcm: ArrayBuffer) => void) | null = null;
  onFallbackNotice: ((message: string) => void) | null = null;
  /** True only while the shopper holds F, after the spoken cue has finished. */
  talking = false;
  #ctx: AudioContext | null = null;
  #stream: MediaStream | null = null;
  #node: AudioWorkletNode | null = null;

  async start(): Promise<void> {
    const baseAudio: MediaTrackConstraints = {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };
    const deviceId = chosenMic();
    try {
      this.#stream = await navigator.mediaDevices.getUserMedia({
        audio: deviceId ? { ...baseAudio, deviceId: { exact: deviceId } } : baseAudio,
      });
    } catch (e) {
      const err = e instanceof DOMException ? e : new DOMException(String(e));
      if (deviceId && (err.name === "OverconstrainedError" || err.name === "NotFoundError")) {
        chooseMic(null);
        this.onFallbackNotice?.(CHOSEN_MIC_MISSING_TEXT);
        this.#stream = await navigator.mediaDevices.getUserMedia({ audio: baseAudio });
      } else {
        throw e;
      }
    }
    this.#ctx = new AudioContext();
    await this.#ctx.audioWorklet.addModule(workletUrl);
    this.#node = new AudioWorkletNode(this.#ctx, "ptt-capture");
    this.#node.port.addEventListener("message", (e: MessageEvent<Float32Array>) => {
      const samples = e.data;
      let sum = 0;
      if (this.talking) for (const v of samples) sum += v * v;
      this.onAudioLevel?.(this.talking ? Math.sqrt(sum / samples.length) : 0);
      this.onAudioData?.(toPcm16(samples, !this.talking));
    });
    this.#node.port.start(); // needed when listening with addEventListener on a MessagePort
    this.#ctx.createMediaStreamSource(this.#stream).connect(this.#node);
  }

  stop(): void {
    this.talking = false;
    this.#node?.port.close();
    this.#node?.disconnect();
    for (const t of this.#stream?.getTracks() ?? []) t.stop();
    void this.#ctx?.close();
    this.#node = null;
    this.#stream = null;
    this.#ctx = null;
  }
}
