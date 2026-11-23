import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupPass } from "./setup-pass";

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  });
  setupPass.clear("alice123");
  setupPass.clear("bob12345");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("setupPass per-username persistence", () => {
  it("persists pass per username in localStorage and isolates other users", () => {
    expect(setupPass.passed("alice123")).toBe(false);
    setupPass.record("alice123");
    expect(setupPass.passed("alice123")).toBe(true);
    expect(store.get("vm_setup_pass:alice123")).toBe("1");
    expect(setupPass.passed("bob12345")).toBe(false);

    setupPass.clear("alice123");
    expect(setupPass.passed("alice123")).toBe(false);
    expect(store.has("vm_setup_pass:alice123")).toBe(false);
  });

  it("reads an existing localStorage pass even before record() is called in this tab", () => {
    store.set("vm_setup_pass:bob12345", "1");
    expect(setupPass.passed("bob12345")).toBe(true);
  });
});
