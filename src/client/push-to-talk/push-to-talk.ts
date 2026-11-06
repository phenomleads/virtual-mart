// PushToTalkController: the only owner of global key listeners (vm-voice-a11y VA-2). Feeds key events to
// the pure state machine and runs its effects. Also caps one hold at MAX_HOLD_MS (Requirement 13.1, 14.1).
import { TimerRegistry } from "../../shared/timers";
import { HOLD_ARM_MS, IDLE, pttStep, type PttEffect, type PttEvent, type PttKey, type PttState } from "./ptt-machine";

export const MAX_HOLD_MS = 30_000;

export type PttHandlers = {
  onActivate: (key: PttKey) => void;
  onRelease: (key: PttKey, reason: string) => void;
  /** Enter when no button has focus: used by pages for their main action. */
  onEnter?: () => void;
};

const isTyping = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable);

export class PushToTalkController {
  #state: PttState = IDLE;
  readonly #timers = new TimerRegistry();
  readonly #handlers: PttHandlers;
  readonly #abort = new AbortController();

  constructor(handlers: PttHandlers) {
    this.#handlers = handlers;
    const opts = { capture: true, signal: this.#abort.signal };
    window.addEventListener("keydown", (e) => this.#onKeyDown(e), opts);
    window.addEventListener("keyup", (e) => this.#feed({ type: "keyup", code: e.code }), opts);
    window.addEventListener("blur", () => this.#feed({ type: "cancel", reason: "blur" }), { signal: this.#abort.signal });
    document.addEventListener("visibilitychange", () => document.hidden && this.#feed({ type: "cancel", reason: "hidden" }), { signal: this.#abort.signal });
  }

  get activeKey(): PttKey | null {
    return this.#state.phase === "active" ? this.#state.key : null;
  }

  /** Ends the current hold as if the key were released (hold cap, call ended). */
  cancel(reason: "cap" | "hidden" | "blur"): void {
    this.#feed({ type: "cancel", reason });
  }

  dispose(): void {
    this.#abort.abort();
    this.#timers.clearAll();
    this.#state = IDLE;
  }

  #onKeyDown(e: KeyboardEvent): void {
    if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement) && !isTyping(e.target) && this.#handlers.onEnter) {
      e.preventDefault();
      this.#handlers.onEnter();
      return;
    }
    const isPtt = e.code === "KeyF" || e.code === "KeyJ";
    const modifier = e.ctrlKey || e.metaKey || e.altKey || e.shiftKey;
    if (isPtt && !modifier && !isTyping(e.target)) e.preventDefault(); // stop Quick Nav and page find
    this.#feed({ type: "keydown", code: e.code, repeat: e.repeat, modifier, typing: isTyping(e.target) });
  }

  #feed(event: PttEvent): void {
    const { state, effects } = pttStep(this.#state, event);
    this.#state = state;
    for (const effect of effects) this.#run(effect);
  }

  #run(effect: PttEffect): void {
    switch (effect.type) {
      case "start_arm_timer":
        this.#timers.once("arm", HOLD_ARM_MS, () => this.#feed({ type: "armed", key: effect.key }));
        return;
      case "stop_arm_timer":
        this.#timers.clear("arm");
        return;
      case "activate":
        this.#timers.once("hold-cap", MAX_HOLD_MS, () => this.#feed({ type: "cancel", reason: "cap" }));
        this.#handlers.onActivate(effect.key);
        return;
      case "release":
        this.#timers.clear("hold-cap");
        this.#handlers.onRelease(effect.key, effect.reason);
        return;
    }
  }
}
