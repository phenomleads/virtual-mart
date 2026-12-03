// AudioWorklet: resamples microphone audio to 16 kHz mono and posts 100 ms chunks (1600 samples), the
// format the voice pipeline expects. Runs on the audio thread. Linear interpolation, as the SDK's own
// capture worklet does.
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;

const TARGET_RATE = 16_000;
const CHUNK = 1600;

class PttCapture extends AudioWorkletProcessor {
  #buf: number[] = [];
  readonly #ratio = sampleRate / TARGET_RATE;

  process(inputs: Float32Array[][]): boolean {
    const ch = inputs[0]?.[0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i += this.#ratio) {
      const k = Math.floor(i);
      const f = i - k;
      const a = ch[k] ?? 0;
      const b = ch[k + 1];
      this.#buf.push(b === undefined ? a : a * (1 - f) + b * f);
    }
    if (this.#buf.length >= CHUNK) {
      const out = new Float32Array(this.#buf);
      this.port.postMessage(out, [out.buffer]);
      this.#buf = [];
    }
    return true;
  }
}

registerProcessor("ptt-capture", PttCapture);
