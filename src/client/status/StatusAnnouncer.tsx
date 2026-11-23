// The only live region in the app (vm-voice-a11y VA-1). Visually hidden; the screen reader reads it.
import { useSyncExternalStore } from "react";
import type { Announcer } from "./announcer";

export function StatusAnnouncer({ announcer }: { announcer: Announcer }) {
  const message = useSyncExternalStore(announcer.subscribe, announcer.getSnapshot);
  return (
    // A div with role="status" and aria-live="assertive" ensures VoiceOver announces cart updates and
    // push-to-talk release cues reliably even when focus moves; Announcer keeps emissions silent during F/J holds
    // and assistant speech (VA-R2).
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
    <div className="visually-hidden" role="status" aria-live="assertive" aria-atomic="true">
      <span key={message.seq}>{message.text}</span>
    </div>
  );
}
