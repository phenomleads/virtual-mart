// On page change, move focus to the page's h1 so screen readers start at the top (VA-R4).
import { useEffect, useRef } from "react";

export function usePageHeading<T extends HTMLHeadingElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return ref;
}
