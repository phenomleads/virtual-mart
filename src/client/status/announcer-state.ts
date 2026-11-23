// Status_Announcer rules (Requirement 12.5, 12.6, option b chosen 2026-11-06). Pure; the React component
// StatusAnnouncer.tsx owns the only live region and renders what this returns.
// - While quiet (F held or the store assistant speaking): send nothing, keep only the latest stage.
// - When the quiet period ends: announce the kept stage once, joined with the cart line after a reply.
// - Outside quiet periods: announce stage changes as they happen.

export type AnnouncerState = { quiet: boolean; keptStage: string | null };
export type AnnouncerStep = { state: AnnouncerState; say: string | null };

export const ANNOUNCER_START: AnnouncerState = { quiet: false, keptStage: null };

export function stageChanged(s: AnnouncerState, stage: string): AnnouncerStep {
  return s.quiet ? { state: { ...s, keptStage: stage }, say: null } : { state: s, say: stage };
}

export function quietStart(s: AnnouncerState): AnnouncerStep {
  return { state: { ...s, quiet: true }, say: null };
}

/** cartLine is given when the quiet period ends because reply audio finished (12.6). */
export function quietEnd(s: AnnouncerState, cartLine: string | null): AnnouncerStep {
  if (!s.quiet) return { state: s, say: cartLine };
  const parts = [s.keptStage, cartLine].filter((x): x is string => Boolean(x));
  return { state: { quiet: false, keptStage: null }, say: parts.length ? parts.join(". ") : null };
}

/** Exits quiet mode without flushing a kept stage (for example when a post-leave cue speaks separately). */
export function quietClear(_s: AnnouncerState): AnnouncerStep {
  return { state: { quiet: false, keptStage: null }, say: null };
}
