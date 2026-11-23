import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TimerRegistry } from "../../shared/timers";
import { INTERIM_LINE, INTERIM_MS, withInterim } from "./interim";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

async function drain<T>(gen: AsyncGenerator<string, T, void>): Promise<{ yielded: string[]; result: T }> {
  const yielded: string[] = [];
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- driving the generator step by step
    const step = await gen.next();
    if (step.done) return { yielded, result: step.value };
    yielded.push(step.value);
  }
}

const failingWork = () => Promise.reject(new Error("model timeout"));

describe("withInterim (Phase 3 F8, Requirements 16.1-16.5, 21.2)", () => {
  it("yields nothing for a fast classification (< 3 s) and clears the timer on success", async () => {
    const timers = new TimerRegistry();
    const turnState = { spoken: false };
    let resolveWork!: (v: string) => void;
    const work = () =>
      new Promise<string>((r) => {
        resolveWork = r;
      });

    const runPromise = drain(withInterim(timers, "interim:conn1", work, turnState));
    expect(timers.has("interim:conn1")).toBe(true);

    vi.advanceTimersByTime(1_200);
    resolveWork("yes");
    const { yielded, result } = await runPromise;

    expect(yielded).toEqual([]);
    expect(result).toBe("yes");
    expect(timers.has("interim:conn1")).toBe(false);
    expect(timers.size).toBe(0);
  });

  it("yields 'One moment. ' once after 3 s for a slow classification, and never yields it twice in one turn", async () => {
    const timers = new TimerRegistry();
    const turnState = { spoken: false };
    let resolveFirst!: (v: string) => void;
    const slowFirst = () =>
      new Promise<string>((r) => {
        resolveFirst = r;
      });

    const gen1 = withInterim(timers, "interim:conn1", slowFirst, turnState);
    const firstStepPromise = gen1.next();

    vi.advanceTimersByTime(INTERIM_MS);
    const firstStep = await firstStepPromise;
    expect(firstStep).toEqual({ done: false, value: INTERIM_LINE });
    expect(turnState.spoken).toBe(true);

    resolveFirst("classified-1");
    const finalStep = await gen1.next();
    expect(finalStep).toEqual({ done: true, value: "classified-1" });
    expect(timers.size).toBe(0);

    // A second slow call in the same turn (where turnState.spoken is already true) never yields a second interim line.
    let resolveSecond!: (v: string) => void;
    const slowSecond = () =>
      new Promise<string>((r) => {
        resolveSecond = r;
      });
    const run2 = drain(withInterim(timers, "interim:conn1", slowSecond, turnState));
    vi.advanceTimersByTime(INTERIM_MS * 2);
    resolveSecond("classified-2");
    const out2 = await run2;
    expect(out2.yielded).toEqual([]);
    expect(out2.result).toBe("classified-2");
    expect(timers.size).toBe(0);
  });

  it("clears the timer on error, abort, call end, and socket close", async () => {
    const timers = new TimerRegistry();

    // 1. Error
    await expect(drain(withInterim(timers, "interim:err", failingWork, { spoken: false }))).rejects.toThrow(
      "model timeout",
    );
    expect(timers.has("interim:err")).toBe(false);

    // 2. Abort
    const ac = new AbortController();
    let resolveAborted!: (v: string) => void;
    const pendingWork = () =>
      new Promise<string>((r) => {
        resolveAborted = r;
      });
    const abortRun = drain(withInterim(timers, "interim:abort", pendingWork, { spoken: false }, ac.signal));
    expect(timers.has("interim:abort")).toBe(true);
    ac.abort();
    expect(timers.has("interim:abort")).toBe(false);
    resolveAborted("done");
    await abortRun;
    expect(timers.size).toBe(0);

    // 3. Call end / socket close explicitly clearing interim:<connection.id>
    let resolveClose!: (v: string) => void;
    const closeRun = drain(
      withInterim(
        timers,
        "interim:close",
        () =>
          new Promise<string>((r) => {
            resolveClose = r;
          }),
        { spoken: false },
      ),
    );
    expect(timers.has("interim:close")).toBe(true);
    timers.clear("interim:close");
    expect(timers.has("interim:close")).toBe(false);
    resolveClose("closed");
    await closeRun;
  });

  it("propagates a rejection that occurs after 'One moment. ' was already yielded, without leaking the timer", async () => {
    const timers = new TimerRegistry();
    const turnState = { spoken: false };
    let rejectSlow!: (err: Error) => void;
    const slowFail = () =>
      new Promise<string>((_, reject) => {
        rejectSlow = reject;
      });

    const gen = withInterim(timers, "interim:slowerr", slowFail, turnState);
    const firstStepPromise = gen.next();
    vi.advanceTimersByTime(INTERIM_MS);
    expect(await firstStepPromise).toEqual({ done: false, value: INTERIM_LINE });

    // Reject while paused between yield and final await
    rejectSlow(new Error("late failure"));
    await Promise.resolve();
    await expect(gen.next()).rejects.toThrow("late failure");
    expect(timers.size).toBe(0);
  });
});
