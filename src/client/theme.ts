// Theme store: remembers "dark" (default) or "light" in localStorage ("vm_theme") and sets data-theme on <html>
// so Login, Setup, Dashboard and Store (including Checkout) all follow the chosen theme (Requirement 10.1, 10.2, 10.6).
export type Theme = "dark" | "light";

const STORAGE_KEY = "vm_theme";
let currentTheme: Theme = "dark";
const listeners = new Set<() => void>();

function readStoredTheme(): Theme {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    return raw === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

function applyToDocument(theme: Theme): void {
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.dataset.theme = theme;
  }
}

/** Called once in main.tsx before the first render so every page opens in the remembered theme (or dark). */
export function initTheme(): Theme {
  currentTheme = readStoredTheme();
  applyToDocument(currentTheme);
  return currentTheme;
}

export function getTheme(): Theme {
  return currentTheme;
}

export function setTheme(next: Theme): void {
  currentTheme = next;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, next);
  } catch {
    // Private browsing or blocked storage: still switch the active document theme.
  }
  applyToDocument(next);
  for (const fn of listeners) fn();
}

export function subscribeTheme(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
