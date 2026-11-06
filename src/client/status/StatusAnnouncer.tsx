// The only live region in the app (vm-voice-a11y VA-1). Visually hidden; the screen reader reads it.
import { useSyncExternalStore } from "react";
import type { Announcer } from "./announcer";

export function StatusAnnouncer({ announcer }: { announcer: Announcer }) {
  const message = useSyncExternalStore(announcer.subscribe, announcer.getSnapshot);
  return (
    // A div with role="status" is the most widely supported live region in VoiceOver and NVDA; the
    // <output> element the lint rule prefers is announced less reliably.
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
    <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
      <span key={message.seq}>{message.text}</span>
    </div>
  );
}
