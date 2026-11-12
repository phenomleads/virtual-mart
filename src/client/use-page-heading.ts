// On page change, move focus to the page's h1 so screen readers start at the top (VA-R4).
import { useEffect, useRef } from "react";

// The tab title names the page too (WCAG 2.4.2): setup changes it per step, so every page sets its own.
export function usePageHeading<T extends HTMLHeadingElement>(title?: string) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (title) document.title = title;
    ref.current?.focus();
  }, [title]);
  return ref;
}
