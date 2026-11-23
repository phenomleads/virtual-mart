import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import * as speech from "../speech";
import { DashboardModel } from "./dashboard-model";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("DashboardModel private room creation and refusal handling (Requirements 4.4, 4.8)", () => {
  it("records the refusal field and message on each field refusal", async () => {
    vi.spyOn(speech, "say").mockResolvedValue("spoken");
    const model = new DashboardModel();

    for (const field of ["name", "areaCode", "invitees"] as const) {
      vi.spyOn(api, "createPrivateRoom").mockResolvedValueOnce({
        ok: false,
        field,
        message: `Refused ${field}`,
      });
      const res = await model.createPrivateRoom({
        name: "My Room",
        areaCode: "M5V 2T6",
        invitees: ["margaret1"],
      });
      expect(res).toEqual({ ok: false, field });
      expect(model.getSnapshot().problemField).toBe(field);
      expect(model.getSnapshot().problem).toBe(`Refused ${field}`);
      expect(model.announcer.getSnapshot().text).toBe(`Refused ${field}`);
    }
  });

  it("announces and speaks 'Private room <name> created. You are in the room.' once on success", async () => {
    const saySpy = vi.spyOn(speech, "say").mockResolvedValue("spoken");
    vi.spyOn(api, "createPrivateRoom").mockResolvedValueOnce({
      ok: true,
      room: {
        key: "p_anashop1_1000",
        name: "Sunny Group",
        hourId: "p_anashop1_1000",
        endsAt: 3_600_000,
        checkedOut: false,
        privateRoom: {
          id: "p_anashop1_1000",
          name: "Sunny Group",
          creator: "anashop1",
          area: { code: "M5V", label: "M5V 2T6", lat: 43.6384, lng: -79.4043 },
        },
      },
    });
    vi.spyOn(api, "rooms").mockResolvedValueOnce({
      ok: true,
      rooms: [],
      mine: null,
    });

    const model = new DashboardModel();
    const beforeSeq = model.announcer.getSnapshot().seq;
    const res = await model.createPrivateRoom({
      name: "Sunny Group",
      areaCode: "M5V 2T6",
      invitees: [],
    });

    expect(res).toEqual({ ok: true, field: null });
    expect(model.announcer.getSnapshot()).toEqual({
      text: "Private room Sunny Group created. You are in the room.",
      seq: beforeSeq + 1,
    });
    expect(saySpy).toHaveBeenCalledTimes(1);
    expect(saySpy).toHaveBeenCalledWith("Private room Sunny Group created. You are in the room.");
  });
});
