// Whether setup passed on this browser for a given username (permission-driven, Option 1B).
// Persisted per username in localStorage so returning shoppers are not interrupted on Dashboard <-> Store
// navigation or reloads, while new users or revoked/prompted mic permissions still go through setup.
const KEY_PREFIX = "vm_setup_pass:";
const memory = new Set<string>();

function keyFor(username: string): string {
  return `${KEY_PREFIX}${username}`;
}

export const setupPass = {
  passed(username: string): boolean {
    if (memory.has(username)) return true;
    try {
      return typeof localStorage !== "undefined" && localStorage.getItem(keyFor(username)) === "1";
    } catch {
      return false;
    }
  },
  record(username: string): void {
    memory.add(username);
    try {
      if (typeof localStorage !== "undefined") localStorage.setItem(keyFor(username), "1");
    } catch {
      // Ignore storage errors (private mode / quota); memory still remembers for this tab.
    }
  },
  clear(username: string): void {
    memory.delete(username);
    try {
      if (typeof localStorage !== "undefined") localStorage.removeItem(keyFor(username));
    } catch {
      // Ignore storage errors.
    }
  },
};
