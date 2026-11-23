// Spoken "One moment." interim filler when answer or allergy classification takes > 3 seconds (Phase 3 F8, Requirement 16).
import type { TimerRegistry } from "../../shared/timers";

export const INTERIM_MS = 3_000;
export const INTERIM_LINE = "One moment. ";

export async function* withInterim<T>(
  timers: TimerRegistry,
  timerKey: string,
  work: () => Promise<T>,
  turnState: { spoken: boolean },
  signal?: AbortSignal,
): AsyncGenerator<string, T, void> {
  if (turnState.spoken) {
    try {
      return await work();
    } finally {
      timers.clear(timerKey);
    }
  }

  const settled = work().then(
    (value) => ({ kind: "done" as const, ok: true as const, value }),
    (error: unknown) => ({ kind: "done" as const, ok: false as const, error }),
  );
  let triggerInterim: (() => void) | null = null;
  const interimPromise = new Promise<{ kind: "interim" }>((resolve) => {
    triggerInterim = () => resolve({ kind: "interim" });
  });
  const onAbort = () => timers.clear(timerKey);
  signal?.addEventListener("abort", onAbort, { once: true });

  // cost-cap: INTERIM_MS (3 s), one-shot; cleared in finally, onCallEnd and onClose
  timers.once(timerKey, INTERIM_MS, () => {
    triggerInterim?.();
  });

  try {
    const first = await Promise.race([settled, interimPromise]);
    if (first.kind === "done") {
      if (!first.ok) throw first.error;
      return first.value;
    }
    if (!turnState.spoken && !signal?.aborted) {
      turnState.spoken = true;
      yield INTERIM_LINE;
    }
    const final = await settled;
    if (!final.ok) throw final.error;
    return final.value;
  } finally {
    signal?.removeEventListener("abort", onAbort);
    timers.clear(timerKey);
  }
}
