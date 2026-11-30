// Push-to-talk key state machine (Requirement 5). Pure: no DOM, no timers. The controller in
// push-to-talk.ts feeds it key events and runs the effects it returns.
// Rules: F = store assistant, J = block party; a hold opens only after HOLD_ARM_MS (accidental taps do
// nothing, D22); the key held first wins and the other does nothing until release (D50); auto-repeat,
// modifier combinations and typing in a text field are ignored.

export const HOLD_ARM_MS = 250;
export type PttKey = "F" | "J";

export type PttState = { phase: "idle" } | { phase: "arming"; key: PttKey } | { phase: "active"; key: PttKey };

export type PttEvent =
  | { type: "keydown"; code: string; repeat: boolean; modifier: boolean; meta?: boolean; typing: boolean }
  | { type: "keyup"; code: string }
  | { type: "armed"; key: PttKey } // the HOLD_ARM_MS timer fired
  | { type: "cancel"; reason: "blur" | "cap" | "hidden" | "meta" }; // window lost focus, hold cap, tab hidden, macOS Cmd chord

export type PttEffect = { type: "start_arm_timer"; key: PttKey } | { type: "stop_arm_timer" } | { type: "activate"; key: PttKey } | { type: "release"; key: PttKey; reason: string };

export const IDLE: PttState = { phase: "idle" };

const KEY_OF: Record<string, PttKey> = { KeyF: "F", KeyJ: "J" };

export function pttStep(state: PttState, event: PttEvent): { state: PttState; effects: PttEffect[] } {
  switch (event.type) {
    case "keydown": {
      // macOS swallows keyup for non-modifier keys released while Command (Meta) is held; cancel now so F/J never stick.
      if ((event.meta || event.code === "MetaLeft" || event.code === "MetaRight") && state.phase !== "idle") {
        if (state.phase === "arming") return { state: IDLE, effects: [{ type: "stop_arm_timer" }] };
        return { state: IDLE, effects: [{ type: "release", key: state.key, reason: "meta" }] };
      }
      const key = KEY_OF[event.code];
      if (!key || event.repeat || event.modifier || event.typing || state.phase !== "idle") return { state, effects: [] };
      return { state: { phase: "arming", key }, effects: [{ type: "start_arm_timer", key }] };
    }
    case "armed":
      if (state.phase !== "arming" || state.key !== event.key) return { state, effects: [] };
      return { state: { phase: "active", key: state.key }, effects: [{ type: "activate", key: state.key }] };
    case "keyup": {
      const key = KEY_OF[event.code];
      if (!key || state.phase === "idle" || state.key !== key) return { state, effects: [] };
      if (state.phase === "arming") return { state: IDLE, effects: [{ type: "stop_arm_timer" }] }; // a tap: nothing happens
      return { state: IDLE, effects: [{ type: "release", key, reason: "keyup" }] };
    }
    case "cancel":
      if (state.phase === "idle") return { state, effects: [] };
      if (state.phase === "arming") return { state: IDLE, effects: [{ type: "stop_arm_timer" }] };
      return { state: IDLE, effects: [{ type: "release", key: state.key, reason: event.reason }] };
  }
}
