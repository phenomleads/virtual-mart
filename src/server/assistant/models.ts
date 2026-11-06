// Model choice (D16): gemma with hidden reasoning off; on an error, a timeout or an empty answer, glm
// once; no further retry (cost rule: no uncapped retries). Requirement 7.3-7.5.
import type { LanguageModel } from "ai";
import { createAI } from "agents/models/ai-sdk";

export const PRIMARY_MODEL = "@cf/google/gemma-4-26b-a4b-it" as const;
export const FALLBACK_MODEL = "@cf/zai-org/glm-4.7-flash" as const;
/**
 * Upper bounds for one model call. Measured 2026-11-06 in local typed turns: answer classification takes
 * 1-2 s and a full turn 1-3 s, but some gemma calls did not return within 30 s; without a bound the
 * shopper heard nothing at all.
 */
export const TURN_TIMEOUT_MS = 8_000;
export const CLASSIFY_TIMEOUT_MS = 4_000;

export class ModelsUnavailableError extends Error {
  constructor(readonly causes: unknown[]) {
    super("Both store assistant models failed");
  }
}

export type ModelRun<T> = { value: T; model: string };
export type ModelTask<T> = (model: LanguageModel, signal: AbortSignal) => Promise<T>;

/**
 * Runs `task` with the primary model, then once with the fallback if the primary throws, times out or
 * `isEmpty` says its answer is unusable. Throws ModelsUnavailableError when both throw or time out.
 * `parent` aborts both (for example when the shopper interrupts the turn).
 */
export async function withFallback<T>(ai: Ai, task: ModelTask<T>, opts: { timeoutMs: number; isEmpty?: (value: T) => boolean; parent?: AbortSignal | undefined }): Promise<ModelRun<T>> {
  const { timeoutMs, isEmpty = () => false, parent } = opts;
  const provider = createAI({ binding: ai });
  const signal = () => (parent ? AbortSignal.any([parent, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs));
  const run = (id: typeof PRIMARY_MODEL | typeof FALLBACK_MODEL) => task(provider(id, { reasoningEffort: null }), signal());
  let primaryCause: unknown;
  const t0 = Date.now();
  try {
    const value = await run(PRIMARY_MODEL);
    console.info(JSON.stringify({ event: "model_ok", model: PRIMARY_MODEL, ms: Date.now() - t0 }));
    if (!isEmpty(value)) return { value, model: PRIMARY_MODEL };
    primaryCause = new Error(`${PRIMARY_MODEL} returned an empty answer`);
  } catch (err) {
    if (parent?.aborted) throw err;
    primaryCause = err;
  }
  console.warn(JSON.stringify({ event: "model_failed", model: PRIMARY_MODEL, ms: Date.now() - t0, cause: String(primaryCause) }));
  try {
    // The fallback's answer is used even when empty: callers apply their own empty-reply guard (9.8).
    return { value: await run(FALLBACK_MODEL), model: FALLBACK_MODEL };
  } catch (err) {
    if (parent?.aborted) throw err;
    console.warn(JSON.stringify({ event: "model_failed", model: FALLBACK_MODEL, cause: String(err) }));
    throw new ModelsUnavailableError([primaryCause, err]);
  }
}
