// Shared theme toggle button for Login, Setup, Dashboard and Store (including Checkout) (Phase 3 F2, Requirement 10).
// Button text names the mode it switches to ("Light mode" while dark is on, "Dark mode" while light is on),
// with aria-pressed={true} while light mode is on. Announces and speaks the change once.
import { useSyncExternalStore } from "react";
import { say } from "./speech";
import type { Announcer } from "./status/announcer";
import { getTheme, setTheme, subscribeTheme, type Theme } from "./theme";

export function ThemeToggle({
  announcer,
  onThemeChange,
  className,
}: {
  announcer: Announcer;
  onThemeChange?: (theme: Theme) => void;
  className?: string;
}) {
  const theme = useSyncExternalStore(subscribeTheme, getTheme);
  const isLight = theme === "light";

  const toggle = () => {
    const next: Theme = isLight ? "dark" : "light";
    setTheme(next);
    onThemeChange?.(next);
    const notice = next === "light" ? "Light mode on" : "Dark mode on";
    announcer.say(notice);
    void say(notice);
  };

  return (
    <button
      type="button"
      className={className ?? "theme-toggle-btn"}
      aria-pressed={isLight}
      onClick={toggle}
    >
      {isLight ? "Dark mode" : "Light mode"}
    </button>
  );
}
