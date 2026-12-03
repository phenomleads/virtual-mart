// Microphone checks for the Setup_Page (Requirement 2, 3; D30; Phase 3 F5, F6, F11). Turns browser errors
// into a cause the shopper can fix, with steps and illustrations for macOS and Windows. Sources for the steps:
//   Chrome site permission: https://support.google.com/chrome/answer/2693767
//   macOS: https://support.apple.com/guide/mac-help/mchla1b1e1fe (Privacy & Security > Microphone)
//   Windows 11: https://support.microsoft.com/en-us/windows/privacy/turn-on-app-permissions-for-your-microphone-in-windows
import { CHOSEN_MIC_MISSING_TEXT, chooseMic, chosenMic } from "../audio/mic-device";

export type MicProblem = "browser-blocked" | "system-blocked" | "dismissed" | "no-device" | "in-use" | "silent" | "unknown";
export type MicResult =
  | { ok: true; stream: MediaStream; fallbackNotice?: string }
  | { ok: false; problem: MicProblem; detail: string };
export type Platform = "mac" | "windows";

export function detectPlatform(): Platform {
  return /Mac/i.test(navigator.userAgent) ? "mac" : "windows";
}

export async function micPermission(): Promise<PermissionState | "unsupported"> {
  try {
    return (await navigator.permissions.query({ name: "microphone" as PermissionName })).state;
  } catch {
    return "unsupported";
  }
}

/**
 * Watches the browser microphone PermissionStatus via its "change" event (Requirement 15).
 * Queries once, attaches one listener, and returns a remover function (no polling timer).
 */
export function watchMicPermission(fn: (state: PermissionState) => void): () => void {
  let active = true;
  let statusObj: PermissionStatus | null = null;
  const onChange = () => {
    if (active && statusObj) fn(statusObj.state);
  };
  void navigator.permissions
    ?.query({ name: "microphone" as PermissionName })
    .then((status) => {
      if (active) {
        statusObj = status;
        status.addEventListener("change", onChange);
      }
      return undefined;
    })
    .catch(() => undefined);
  return () => {
    active = false;
    statusObj?.removeEventListener("change", onChange);
    statusObj = null;
  };
}

// Chrome reports an operating-system block as NotAllowedError with "Permission denied by system", while
// the site permission still reads "granted" or "prompt".
export async function requestMic(deviceId?: string | null): Promise<MicResult> {
  const before = await micPermission();
  const requestedId = deviceId === undefined ? chosenMic() : deviceId;
  try {
    const constraints: MediaStreamConstraints = requestedId
      ? { audio: { deviceId: { exact: requestedId } } }
      : { audio: true };
    return { ok: true, stream: await navigator.mediaDevices.getUserMedia(constraints) };
  } catch (e) {
    const firstErr = e instanceof DOMException ? e : new DOMException(String(e));
    if (requestedId && (firstErr.name === "OverconstrainedError" || firstErr.name === "NotFoundError")) {
      chooseMic(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        return { ok: true, stream, fallbackNotice: CHOSEN_MIC_MISSING_TEXT };
      } catch (retryErr) {
        return classifyMicError(retryErr, before);
      }
    }
    return classifyMicError(firstErr, before);
  }
}

async function classifyMicError(e: unknown, before: PermissionState | "unsupported"): Promise<MicResult> {
  const err = e instanceof DOMException ? e : new DOMException(String(e));
  const detail = `${err.name}: ${err.message || err.name}`;
  if (err.name === "NotAllowedError") {
    if (/system/i.test(err.message)) return { ok: false, problem: "system-blocked", detail };
    const after = await micPermission();
    if (before === "prompt" && after === "prompt") return { ok: false, problem: "dismissed", detail };
    return { ok: false, problem: "browser-blocked", detail };
  }
  if (err.name === "NotFoundError" || err.name === "OverconstrainedError") return { ok: false, problem: "no-device", detail };
  if (err.name === "NotReadableError" || err.name === "AbortError") return { ok: false, problem: "in-use", detail };
  return { ok: false, problem: "unknown", detail };
}

export type Fix = { title: string; steps: string[]; spoken: string; drawing?: string; detail?: string };

const CHROME_BLOCKED: Fix = {
  title: "Chrome is blocking the microphone for Virtual Mart",
  steps: [
    "Look at the address bar at the top of Chrome.",
    "Click the icon just to the left of the web address. Chrome calls it View site information.",
    "Find Microphone and switch it on, or choose Allow.",
    "Click Reload if Chrome asks. This page continues by itself.",
  ],
  spoken: "Chrome is blocking the microphone for this site. Ask a helper, or do this: at the top of Chrome, left of the web address, open View site information. Turn Microphone on, then reload. I will continue by myself when it is on.",
  drawing: "/setup/chrome-site-settings.svg",
};

const SYSTEM_BLOCKED: Record<Platform, Fix> = {
  mac: {
    title: "Your Mac is not letting Chrome use the microphone",
    steps: [
      "Click the Apple menu at the top left of the screen, then System Settings.",
      "In the sidebar, click Privacy and Security.",
      "Click Microphone.",
      "Turn on Google Chrome. If your Mac asks, choose Quit and Reopen, then come back to this page.",
    ],
    spoken: "Your Mac is not letting Chrome use the microphone. Open the Apple menu, then System Settings, then Privacy and Security, then Microphone, and turn on Google Chrome. Then come back to this page.",
    drawing: "/setup/macos-privacy-microphone.svg",
  },
  windows: {
    title: "Windows is not letting Chrome use the microphone",
    steps: [
      "Press the Windows key and I together to open Settings.",
      "Click Privacy and security, then Microphone.",
      "Turn on Microphone access.",
      "Scroll down and turn on Let desktop apps access your microphone. Chrome is a desktop app.",
      "Come back to this page and choose Check again.",
    ],
    spoken: "Windows is not letting Chrome use the microphone. Press the Windows key and I to open Settings. Choose Privacy and security, then Microphone. Turn on Microphone access, and turn on Let desktop apps access your microphone. Then come back and choose Check again.",
    drawing: "/setup/os-privacy-microphone.svg",
  },
};

export function fixFor(problem: MicProblem, platform: Platform, detail?: string): Fix {
  switch (problem) {
    case "browser-blocked":
      return { ...CHROME_BLOCKED, detail: detail ?? "NotAllowedError: Permission denied in browser" };
    case "system-blocked":
      return { ...SYSTEM_BLOCKED[platform], detail: detail ?? "NotAllowedError: Permission denied by system" };
    case "dismissed":
      return {
        title: "The microphone question was closed",
        steps: ["Choose Check again.", "When Chrome asks, choose Allow while visiting the site."],
        spoken: "The microphone question was closed. Choose Check again, then choose Allow while visiting the site.",
        drawing: "/setup/browser-permission-prompt.svg",
        detail: detail ?? "NotAllowedError: Permission prompt dismissed",
      };
    case "no-device":
      return {
        title: "No microphone found",
        steps: ["Plug in a headset or microphone, or turn on your Bluetooth headset.", "Choose Check again."],
        spoken: "I cannot find a microphone. Plug in a headset or microphone, then choose Check again.",
        drawing: "/setup/connect-microphone.svg",
        detail: detail ?? "NotFoundError: Requested microphone device not found",
      };
    case "in-use":
      return {
        title: "Another app is using the microphone",
        steps: ["Close apps that use the microphone, like Zoom, Teams or FaceTime.", "Choose Check again."],
        spoken: "Another app may be using the microphone. Close apps like Zoom or Teams, then choose Check again.",
        drawing: "/setup/close-other-apps.svg",
        detail: detail ?? "NotReadableError: Could not start audio source",
      };
    case "silent":
      return {
        title: "We can't hear you yet",
        steps: [
          "Check the mute switch on your headset or its cable.",
          platform === "mac"
            ? "Apple menu, System Settings, Sound, Input: pick your microphone and check the level moves when you talk."
            : "Settings, System, Sound, Input: pick your microphone and check the level moves when you talk.",
          "Choose Try recording again.",
        ],
        spoken: "I can't hear you yet. Check the mute switch on your headset, and check your sound input settings. Then choose Try recording again.",
        drawing: "/setup/check-mute-and-input.svg",
        detail: detail ?? "SilentAudioError: Microphone input level stayed below threshold",
      };
    case "unknown":
      return {
        title: "Something went wrong with the microphone",
        steps: ["Reload the page.", "If it keeps happening, restart Chrome."],
        spoken: "Something went wrong with the microphone. Reload the page, or restart Chrome.",
        drawing: "/setup/reload-browser.svg",
        detail: detail ?? "UnknownError: Microphone check failed",
      };
  }
}

/** Live input level 0..1 until the returned stop() is called. */
export function meter(stream: MediaStream, onLevel: (level: number) => void): () => void {
  const ctx = new AudioContext();
  // Chrome may create the context suspended when no key press came just before; the bar would stay empty.
  void ctx.resume();
  const src = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  src.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  let frame = 0;
  const tick = () => {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    onLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4));
    frame = requestAnimationFrame(tick);
  };
  tick();
  return () => {
    cancelAnimationFrame(frame);
    src.disconnect();
    void ctx.close();
  };
}
