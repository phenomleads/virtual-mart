import { afterEach, describe, expect, it, vi } from "vitest";
import { watchMicPermission } from "../setup/mic-check";
import { chooseMic, chosenMic, listMics, onMicsChanged } from "./mic-device";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("mic-device and watchMicPermission (Requirements 14.3, 14.5, 15.3)", () => {
  it("persists chosenMic across device list changes and removes the devicechange listener on cleanup", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });

    const listeners = new Set<() => void>();
    let devices = [
      { kind: "audioinput", deviceId: "mic-1", label: "USB Headset" },
      { kind: "audioinput", deviceId: "mic-2", label: "Built-in Mic" },
    ];
    vi.stubGlobal("navigator", {
      mediaDevices: {
        enumerateDevices: async () => devices,
        addEventListener: (ev: string, fn: () => void) => {
          if (ev === "devicechange") listeners.add(fn);
        },
        removeEventListener: (ev: string, fn: () => void) => {
          if (ev === "devicechange") listeners.delete(fn);
        },
      },
    });

    chooseMic("mic-1");
    expect(chosenMic()).toBe("mic-1");
    expect(await listMics()).toEqual([
      { deviceId: "mic-1", label: "USB Headset" },
      { deviceId: "mic-2", label: "Built-in Mic" },
    ]);

    let changedCalls = 0;
    const stop = onMicsChanged(() => {
      changedCalls += 1;
    });

    devices = [...devices, { kind: "audioinput", deviceId: "mic-3", label: "Desk Mic" }];
    for (const fn of listeners) fn();
    expect(changedCalls).toBe(1);
    expect(chosenMic()).toBe("mic-1");

    stop();
    expect(listeners.size).toBe(0);
    for (const fn of listeners) fn();
    expect(changedCalls).toBe(1);
  });

  it("watchMicPermission attaches a single change listener and detaches it on cleanup", async () => {
    const permListeners = new Set<() => void>();
    const fakeStatus = {
      state: "granted" as PermissionState,
      addEventListener: (ev: string, fn: () => void) => {
        if (ev === "change") permListeners.add(fn);
      },
      removeEventListener: (ev: string, fn: () => void) => {
        if (ev === "change") permListeners.delete(fn);
      },
    };

    vi.stubGlobal("navigator", {
      permissions: {
        query: async () => fakeStatus,
      },
    });

    const observed: PermissionState[] = [];
    const unwatch = watchMicPermission((s) => observed.push(s));
    await Promise.resolve();
    await Promise.resolve();

    expect(permListeners.size).toBe(1);
    fakeStatus.state = "denied";
    for (const fn of permListeners) fn();
    expect(observed).toEqual(["denied"]);

    unwatch();
    expect(permListeners.size).toBe(0);
  });
});
