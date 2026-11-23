import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import * as speech from "../speech";
import { DashboardModel } from "./dashboard-model";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("DashboardModel public and private room creation and refusal handling", () => {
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
        areaCode: "M5V",
        invitees: ["margaret1"],
      });
      expect(res).toEqual({ ok: false, field });
      expect(model.getSnapshot().problemField).toBe(field);
      expect(model.getSnapshot().problem).toBe(`Refused ${field}`);
      expect(model.announcer.getSnapshot().text).toBe(`Refused ${field}`);
    }
  });

  it("announces and speaks on public room start and returns existingRoomId on nearby refusal", async () => {
    const saySpy = vi.spyOn(speech, "say").mockResolvedValue("spoken");
    vi.spyOn(api, "createPublicRoom").mockResolvedValueOnce({
      ok: true,
      room: {
        key: "pub_94103_1000",
        kind: "public",
        name: "SoMa (94103)",
        area: { code: "94103", label: "SoMa (94103)", city: "san-francisco", lat: 37.773, lng: -122.4113 },
        hourId: "pub_94103_1000",
        endsAt: 3_600_000,
        checkedOut: false,
        privateRoom: null,
      },
    });
    vi.spyOn(api, "rooms").mockResolvedValue({ ok: true, rooms: [], mine: null });

    const model = new DashboardModel();
    const res = await model.createPublicRoom("94103");
    expect(res).toEqual({ ok: true, field: null });
    expect(model.announcer.getSnapshot().text).toBe("Public room SoMa (94103) started. You are in the room.");
    expect(saySpy).toHaveBeenCalledWith("Public room SoMa (94103) started. You are in the room.");

    vi.spyOn(api, "createPublicRoom").mockResolvedValueOnce({
      ok: false,
      field: "existing",
      existingRoomId: "pub_94103_1000",
      message: "SoMa (94103) is already open nearby (6.5 km away, within 10 km). Enter that room instead.",
    });
    const refused = await model.createPublicRoom("94122");
    expect(refused).toEqual({ ok: false, field: "existing", existingRoomId: "pub_94103_1000" });
  });

  it("announces and speaks 'Private room <name> created. You are in the room.' once on success", async () => {
    const saySpy = vi.spyOn(speech, "say").mockResolvedValue("spoken");
    const area = { code: "M5V", label: "Downtown Toronto (M5V)", city: "toronto" as const, lat: 43.6384, lng: -79.4043 };
    vi.spyOn(api, "createPrivateRoom").mockResolvedValueOnce({
      ok: true,
      room: {
        key: "p_anashop1_1000",
        kind: "private",
        name: "Sunny Group",
        area,
        hourId: "p_anashop1_1000",
        endsAt: 3_600_000,
        checkedOut: false,
        privateRoom: {
          id: "p_anashop1_1000",
          name: "Sunny Group",
          creator: "anashop1",
          area,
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
      areaCode: "M5V",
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
