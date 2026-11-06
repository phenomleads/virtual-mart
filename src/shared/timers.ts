// Timer registry: the only place that calls setTimeout (cost rule COST-3, design Property 8).
// One-shot timers only, each under a name; setting a name again replaces the old timer; clearAll() on
// every call end, page hide or object shutdown leaves nothing running.
export type TimerHandle = ReturnType<typeof setTimeout>;

export class TimerRegistry {
  readonly #timers = new Map<string, TimerHandle>();

  /** Runs fn once after ms. A timer already under this name is cancelled first. */
  once(name: string, ms: number, fn: () => void): void {
    this.clear(name);
    this.#timers.set(
      name,
      setTimeout(() => {
        this.#timers.delete(name);
        fn();
      }, ms),
    );
  }

  clear(name: string): void {
    const t = this.#timers.get(name);
    if (t !== undefined) clearTimeout(t);
    this.#timers.delete(name);
  }

  clearAll(): void {
    for (const t of this.#timers.values()) clearTimeout(t);
    this.#timers.clear();
  }

  has(name: string): boolean {
    return this.#timers.has(name);
  }

  get size(): number {
    return this.#timers.size;
  }
}
