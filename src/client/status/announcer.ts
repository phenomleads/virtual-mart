// Status_Announcer store: holds the text for the single live region (StatusAnnouncer.tsx) and applies
// the quiet rules from announcer-state.ts.
import { ANNOUNCER_START, quietClear, quietEnd, quietStart, stageChanged, type AnnouncerState, type AnnouncerStep } from "./announcer-state";

export class Announcer {
  #state: AnnouncerState = ANNOUNCER_START;
  #message = { text: "", seq: 0 };
  readonly #listeners = new Set<() => void>();

  subscribe = (fn: () => void): (() => void) => {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  };
  getSnapshot = (): { text: string; seq: number } => this.#message;

  get quiet(): boolean {
    return this.#state.quiet;
  }

  stage(text: string): void {
    this.#apply(stageChanged(this.#state, text));
  }
  beginQuiet(): void {
    this.#apply(quietStart(this.#state));
  }
  endQuiet(cartLine: string | null): void {
    this.#apply(quietEnd(this.#state, cartLine));
  }
  clearQuiet(): void {
    this.#apply(quietClear(this.#state));
  }
  /** Things the shopper must hear now, outside the store assistant flow (errors, page changes). */
  say(text: string): void {
    if (this.#state.quiet) this.#apply(stageChanged(this.#state, text));
    else this.#emit(text);
  }

  #apply(step: AnnouncerStep): void {
    this.#state = step.state;
    if (step.say) this.#emit(step.say);
  }
  #emit(text: string): void {
    // seq changes even when the text repeats, so the region re-renders and the screen reader speaks again.
    this.#message = { text, seq: this.#message.seq + 1 };
    for (const fn of this.#listeners) fn();
  }
}
