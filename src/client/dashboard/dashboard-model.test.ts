import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { DashboardModel } from "./dashboard-model";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("DashboardModel public and private room creation and refusal handling", () => {
  it("records the refusal field and announces the message via StatusAnnouncer on each field refusal", async () => {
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

  it("announces on public room start and returns existingRoomId on nearby refusal", async () => {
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

    vi.spyOn(api, "createPublicRoom").mockResolvedValueOnce({
      ok: false,
      field: "existing",
      existingRoomId: "pub_94103_1000",
      message: "SoMa (94103) is already open nearby (6.5 km away, within 10 km). Enter that room instead.",
    });
    const refused = await model.createPublicRoom("94122");
    expect(refused).toEqual({ ok: false, field: "existing", existingRoomId: "pub_94103_1000" });
  });

  it("announces 'Private room <name> created. You are in the room.' once via StatusAnnouncer on success", async () => {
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
  });

  it("suggests closest hub and saves delivery address, reloading rooms when a room was left", async () => {
    vi.spyOn(api, "suggestHub").mockResolvedValueOnce({
      ok: true,
      city: "toronto",
      postalCode: "M5H 2M9",
      lookupKey: "M5H",
      closestHubCode: "M5V",
      hubs: [{ code: "M5V", name: "Downtown Toronto (M5V)", neighborhood: "Downtown Toronto", distanceKm: 2.1 }],
    });
    const model = new DashboardModel();
    const sug = await model.suggestHub("toronto", "m5h2m9");
    expect(sug).toMatchObject({ ok: true, closestHubCode: "M5V", postalCode: "M5H 2M9" });
    expect(model.announcer.getSnapshot().text).toBe(
      "Closest supported hub to M5H 2M9 is Downtown Toronto (M5V) (2.1 kilometers away).",
    );

    const savedAddress = {
      city: "san-francisco" as const,
      street: "450 Hayes St, Apt 2A",
      postalCode: "94102",
      hubCode: "94103",
      hubName: "SoMa (94103)",
      distanceKm: 1.0,
      savedAt: 5_000,
    };
    vi.spyOn(api, "saveAddress").mockResolvedValueOnce({
      ok: true,
      address: savedAddress,
      hubs: [{ code: "94103", name: "SoMa (94103)", neighborhood: "SoMa", distanceKm: 1.0 }],
      leftRoomName: "Downtown Toronto (M5V)",
    });
    const roomsSpy = vi.spyOn(api, "rooms").mockResolvedValueOnce({ ok: true, rooms: [], mine: null });
    const saved = await model.saveAddress({
      city: "san-francisco",
      street: "450 Hayes St, Apt 2A",
      postalCode: "94102",
    });
    expect(saved).toEqual({ ok: true, address: savedAddress });
    expect(roomsSpy).toHaveBeenCalledTimes(1);
    expect(model.getSnapshot().address).toEqual(savedAddress);
    expect(model.announcer.getSnapshot().text).toContain("Left Downtown Toronto (M5V) because your delivery hub changed.");
  });

  it("enterOrStartPublicHub starts an idle hub or seamlessly joins existingRoomId on overlap", async () => {
    const model = new DashboardModel();
    vi.spyOn(api, "createPublicRoom").mockResolvedValueOnce({
      ok: false,
      field: "existing",
      existingRoomId: "pub_M5V_1000",
      message: "Downtown Toronto (M5V) is already open nearby.",
    });
    const enterSpy = vi.spyOn(api, "enterRoom").mockResolvedValueOnce({
      ok: true,
      room: {
        key: "pub_M5V_1000",
        kind: "public",
        name: "Downtown Toronto (M5V)",
        area: { code: "M5V", label: "Downtown Toronto (M5V)", city: "toronto", lat: 43.6384, lng: -79.4043 },
        hourId: "pub_M5V_1000",
        endsAt: 3_600_000,
        checkedOut: false,
        privateRoom: null,
      },
    });
    vi.spyOn(api, "rooms").mockResolvedValue({ ok: true, rooms: [], mine: null });

    await model.enterOrStartPublicHub("M4E");
    expect(enterSpy).toHaveBeenCalledWith("pub_M5V_1000");
    expect(model.announcer.getSnapshot().text).toContain("You are in Downtown Toronto (M5V)");
  });
});
