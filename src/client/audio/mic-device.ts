// Microphone device list and session choice (Phase 3 F5, Requirement 14).
// Stored in sessionStorage under "vm_mic"; listens to navigator.mediaDevices "devicechange" with no polling timer.
export type MicOption = { deviceId: string; label: string };

const STORAGE_KEY = "vm_mic";

export const CHOSEN_MIC_MISSING_TEXT = "Your chosen microphone is not connected. Using the default microphone.";
export const MIC_BUSY_HINT = "Stop talking to change the microphone.";
export const BLOCK_PARTY_DEFAULT_MIC_TEXT = "The Block party uses your default microphone";

const choiceListeners = new Set<() => void>();

export function chosenMic(): string | null {
  try {
    const val = globalThis.sessionStorage?.getItem(STORAGE_KEY);
    return val && val !== "default" ? val : null;
  } catch {
    return null;
  }
}

export function chooseMic(deviceId: string | null): void {
  try {
    if (!deviceId || deviceId === "default") globalThis.sessionStorage?.removeItem(STORAGE_KEY);
    else globalThis.sessionStorage?.setItem(STORAGE_KEY, deviceId);
  } catch {
    // Ignore storage errors in restricted environments.
  }
  for (const fn of choiceListeners) fn();
}

export async function listMics(): Promise<MicOption[]> {
  try {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    const audioInputs = devices.filter((d) => d.kind === "audioinput" && Boolean(d.deviceId) && d.deviceId !== "default");
    return audioInputs.map((d, idx) => ({
      deviceId: d.deviceId,
      label: d.label.trim() || `Microphone ${idx + 1}`,
    }));
  } catch {
    return [];
  }
}

export function onMicsChanged(fn: () => void): () => void {
  choiceListeners.add(fn);
  const md = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
  md?.addEventListener?.("devicechange", fn);
  return () => {
    choiceListeners.delete(fn);
    md?.removeEventListener?.("devicechange", fn);
  };
}
