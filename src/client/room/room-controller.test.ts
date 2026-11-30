import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import * as micDevice from "../audio/mic-device";

const mockMeeting = {
  self: {
    name: "margaret1",
    audioEnabled: false,
    getAudioDevices: vi.fn<() => Promise<MediaDeviceInfo[]>>(),
    setDevice: vi.fn<(d: MediaDeviceInfo) => Promise<void>>(),
    enableAudio: vi.fn<() => Promise<void>>(),
    disableAudio: vi.fn<() => Promise<void>>(),
    on: vi.fn<(...args: unknown[]) => void>(),
  },
  participants: {
    joined: {
      toArray: () => [],
      on: vi.fn<(...args: unknown[]) => void>(),
    },
    on: vi.fn<(...args: unknown[]) => void>(),
    broadcastMessage: vi.fn<(...args: unknown[]) => Promise<void>>(),
  },
  ai: {
    on: vi.fn<(...args: unknown[]) => void>(),
  },
  join: vi.fn<() => Promise<void>>(),
  leave: vi.fn<() => Promise<void>>(),
};

vi.mock("@cloudflare/realtimekit", () => ({
  default: {
    init: vi.fn<() => Promise<typeof mockMeeting>>(async () => mockMeeting),
  },
}));

vi.mock("@cloudflare/realtimekit-ui/loader", () => ({
  defineCustomElements: vi.fn<() => void>(),
}));

import { ROOM_AFTER_RELEASE_MS, RoomController } from "./room-controller";

const fakeAudioEl = { hidden: false, meeting: undefined as unknown, remove: vi.fn<() => void>() };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("document", {
    createElement: vi.fn<() => typeof fakeAudioEl>(() => fakeAudioEl),
    body: { append: vi.fn<(el: unknown) => void>() },
  });
  mockMeeting.self.audioEnabled = false;
  mockMeeting.self.getAudioDevices.mockReset().mockResolvedValue([
    { deviceId: "default", kind: "audioinput", label: "Default", groupId: "", toJSON: () => ({}) },
    { deviceId: "usb-mic", kind: "audioinput", label: "USB Mic", groupId: "", toJSON: () => ({}) },
  ]);
  mockMeeting.self.setDevice.mockReset().mockResolvedValue(undefined);
  mockMeeting.self.enableAudio.mockReset().mockImplementation(async () => {
    mockMeeting.self.audioEnabled = true;
  });
  mockMeeting.self.disableAudio.mockReset().mockImplementation(async () => {
    mockMeeting.self.audioEnabled = false;
  });
  mockMeeting.self.on.mockReset();
  mockMeeting.participants.joined.on.mockReset();
  mockMeeting.participants.on.mockReset();
  mockMeeting.ai.on.mockReset();
  mockMeeting.join.mockReset().mockResolvedValue(undefined);
  mockMeeting.leave.mockReset().mockResolvedValue(undefined);
  fakeAudioEl.remove.mockReset();
    vi.spyOn(api, "roomToken").mockResolvedValue({
    ok: true,
    token: "tok",
    visit: 7,
    room: {
      key: "pub_M5V_1000",
      kind: "public",
      name: "Downtown Toronto (M5V)",
      area: { code: "M5V", label: "Downtown Toronto (M5V)", city: "toronto", lat: 43.6384, lng: -79.4043 },
      hourId: "pub_M5V_1000",
      endsAt: Date.now() + 30 * 60 * 1000,
      checkedOut: false,
      privateRoom: null,
    },
  });
  vi.spyOn(api, "roomLeave").mockResolvedValue({ ok: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function makeController(onAfterReleaseLeave = vi.fn<() => void>()) {
  return {
    ctrl: new RoomController("margaret1", {
      onLeftByCap: vi.fn<(m: string) => void>(),
      onProblem: vi.fn<(m: string) => void>(),
      onOwnLine: vi.fn<(t: string) => void>(),
      onRoomChanged: vi.fn<() => void>(),
      onAfterReleaseLeave,
    }),
    onAfterReleaseLeave,
  };
}

describe("RoomController post-release leave and mic selection", () => {
  it("skips setDevice for default mic, leaves after 2 s, and fires onAfterReleaseLeave", async () => {
    vi.spyOn(micDevice, "chosenMic").mockReturnValue(null);
    const { ctrl, onAfterReleaseLeave } = makeController();
    expect(ROOM_AFTER_RELEASE_MS).toBe(2_000);

    expect(await ctrl.join()).toBe(true);
    ctrl.hold();
    await vi.advanceTimersByTimeAsync(0);
    expect(mockMeeting.self.getAudioDevices).not.toHaveBeenCalled();
    expect(mockMeeting.self.setDevice).not.toHaveBeenCalled();
    expect(mockMeeting.self.enableAudio).toHaveBeenCalledTimes(1);

    ctrl.release();
    await vi.advanceTimersByTimeAsync(0);
    expect(mockMeeting.self.disableAudio).toHaveBeenCalledTimes(1);
    expect(mockMeeting.leave).not.toHaveBeenCalled();
    expect(onAfterReleaseLeave).not.toHaveBeenCalled();
    expect(ctrl.isIn).toBe(true);

    // Still in during the 2 s grace window so final transcripts can arrive.
    await vi.advanceTimersByTimeAsync(ROOM_AFTER_RELEASE_MS - 100);
    expect(mockMeeting.leave).not.toHaveBeenCalled();
    expect(onAfterReleaseLeave).not.toHaveBeenCalled();

    // Leaves cleanly once ROOM_AFTER_RELEASE_MS elapses and notifies after meeting.leave() settles.
    await vi.advanceTimersByTimeAsync(100);
    expect(api.roomLeave).toHaveBeenCalledWith(7);
    expect(mockMeeting.leave).toHaveBeenCalledTimes(1);
    expect(onAfterReleaseLeave).toHaveBeenCalledTimes(1);
    expect(ctrl.isIn).toBe(false);
    ctrl.dispose();
  });

  it("fires roomLeave synchronously before awaiting meeting.leave so pagehide still notifies the server", async () => {
    const order: string[] = [];
    vi.spyOn(api, "roomLeave").mockImplementation(async (visit) => {
      order.push(`roomLeave:${String(visit)}`);
      return { ok: true };
    });
    mockMeeting.leave.mockImplementation(async () => {
      await Promise.resolve();
      order.push("meeting.leave");
    });
    const { ctrl } = makeController();
    expect(await ctrl.join()).toBe(true);
    await ctrl.leave();
    expect(order).toEqual(["roomLeave:7", "meeting.leave"]);
    ctrl.dispose();
  });

  it("cancels an in-flight join if leave() runs before meeting.join resolves", async () => {
    let finishJoin!: () => void;
    mockMeeting.join.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishJoin = resolve;
        }),
    );
    const { ctrl } = makeController();
    const joining = ctrl.join();
    await Promise.resolve();
    await Promise.resolve();
    // User releases J or hides tab while WebRTC join is still in flight.
    await ctrl.leave();
    finishJoin();
    expect(await joining).toBe(false);
    expect(api.roomLeave).toHaveBeenCalledWith(7);
    expect(mockMeeting.leave).toHaveBeenCalledTimes(1);
    expect(ctrl.isIn).toBe(false);
    ctrl.dispose();
  });

  it("cancels post-release leave on quick re-hold and avoids redundant setDevice for the same custom mic", async () => {
    vi.spyOn(micDevice, "chosenMic").mockReturnValue("usb-mic");
    const { ctrl, onAfterReleaseLeave } = makeController();

    expect(await ctrl.join()).toBe(true);
    ctrl.hold();
    await vi.advanceTimersByTimeAsync(0);
    expect(mockMeeting.self.setDevice).toHaveBeenCalledTimes(1);

    ctrl.release();
    await vi.advanceTimersByTimeAsync(ROOM_AFTER_RELEASE_MS - 500);
    // Re-pressing J before the leave timer fires cancels leave and reuses the meeting without setDevice again.
    ctrl.cancelPendingLeave();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(mockMeeting.leave).not.toHaveBeenCalled();
    expect(onAfterReleaseLeave).not.toHaveBeenCalled();

    ctrl.hold();
    await vi.advanceTimersByTimeAsync(0);
    expect(mockMeeting.self.setDevice).toHaveBeenCalledTimes(1);
    expect(mockMeeting.self.enableAudio).toHaveBeenCalledTimes(2);

    ctrl.dispose();
  });
});
