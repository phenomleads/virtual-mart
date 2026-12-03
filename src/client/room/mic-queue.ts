// Block party microphone call queue (Requirement 10.7, 10.8; spike 03 ERR1100). The RealtimeKit SDK rejects
// overlapping enableAudio/disableAudio calls, so calls run one at a time, and each call targets the J
// state at the moment it starts. A quick press and release therefore settles on the right state.
export type MicPort = {
  isOn(): boolean;
  enable(): Promise<void>;
  disable(): Promise<void>;
};

export class MicQueue {
  #chain: Promise<void> = Promise.resolve();
  readonly #port: MicPort;
  readonly #want: () => boolean;
  readonly #onError: (err: unknown) => void;

  /** `want` reads the current J state; `onError` receives SDK errors (the queue keeps going). */
  constructor(port: MicPort, want: () => boolean, onError: (err: unknown) => void) {
    this.#port = port;
    this.#want = want;
    this.#onError = onError;
  }

  /** Moves the microphone to the J state, after every earlier call has finished. */
  sync(): Promise<void> {
    this.#chain = this.#chain.then(() => this.#step());
    return this.#chain;
  }

  async #step(): Promise<void> {
    const want = this.#want();
    if (want === this.#port.isOn()) return;
    try {
      await (want ? this.#port.enable() : this.#port.disable());
    } catch (err) {
      this.#onError(err);
    }
  }
}
