import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AREA_CODE_REFUSAL,
  AREA_REGION_REFUSAL,
} from "../../src/shared/area-code";
import {
  isInvitedOnlyRoom,
  ROOM_INVITEES_REFUSAL,
  ROOM_MEETING_FAILED_REFUSAL,
  ROOM_NAME_REFUSAL,
  roomEndsAt,
  type RoomOverviewItem,
} from "../../src/shared/rooms";
import { TEST_SITE_PASSWORD } from "./apply-migrations";

async function signIn(username: string): Promise<string> {
  const res = await exports.default.fetch("https://example.com/api/login", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.0.0.1" },
    body: JSON.stringify({ username, password: TEST_SITE_PASSWORD }),
  });
  expect(res.status).toBe(200);
  const raw = res.headers.get("set-cookie") ?? "";
  return raw.split(";")[0] ?? "";
}

const apiPost = (path: string, body: unknown, cookie?: string) =>
  exports.default.fetch(`https://example.com${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });

const apiGet = (path: string, cookie?: string) =>
  exports.default.fetch(`https://example.com${path}`, {
    headers: cookie ? { cookie } : {},
  });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("private rooms (Phase 3 F1, Requirements 4-9)", () => {
  it("each private room route answers 401 without a session", async () => {
    const c1 = await apiPost("/api/rooms/private", { name: "Ana Room", areaCode: "M5V 2T6", invitees: [] });
    expect(c1.status).toBe(401);
    await c1.text();

    const c2 = await apiPost("/api/rooms/private/allow", { roomId: "p_anashop1_1000", username: "bobshop1" });
    expect(c2.status).toBe(401);
    await c2.text();
  });

  it("validates room name, area code, supported region, and max 4 invitees with exact field and message", async () => {
    const cookie = await signIn("valuser1");

    const badName = await apiPost("/api/rooms/private", { name: "ab", areaCode: "M5V 2T6", invitees: [] }, cookie);
    expect(badName.status).toBe(400);
    expect(await badName.json()).toEqual({ ok: false, field: "name", message: ROOM_NAME_REFUSAL });

    const badCode = await apiPost("/api/rooms/private", { name: "Sunny Room", areaCode: "W1A 1A1", invitees: [] }, cookie);
    expect(badCode.status).toBe(400);
    expect(await badCode.json()).toEqual({ ok: false, field: "areaCode", message: AREA_CODE_REFUSAL });

    const outRegion = await apiPost("/api/rooms/private", { name: "Sunny Room", areaCode: "H2X 1Y4", invitees: [] }, cookie);
    expect(outRegion.status).toBe(400);
    expect(await outRegion.json()).toEqual({ ok: false, field: "areaCode", message: AREA_REGION_REFUSAL });

    const tooMany = await apiPost(
      "/api/rooms/private",
      {
        name: "Sunny Room",
        areaCode: "94103",
        invitees: ["friend01", "friend02", "friend03", "friend04", "friend05"],
      },
      cookie,
    );
    expect(tooMany.status).toBe(400);
    expect(await tooMany.json()).toEqual({ ok: false, field: "invitees", message: ROOM_INVITEES_REFUSAL });
  });

  it("makes no room when RealtimeKit meeting creation fails", async () => {
    const cookie = await signIn("failuser1");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, errors: ["boom"] }), { status: 500 }),
    );

    const res = await apiPost("/api/rooms/private", { name: "Fail Room", areaCode: "M5V 2T6", invitees: [] }, cookie);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, field: null, message: ROOM_MEETING_FAILED_REFUSAL });

    const roomsRes = await apiGet("/api/rooms", cookie);
    const overview = (await roomsRes.json()) as { mine: unknown; rooms: RoomOverviewItem[] };
    expect(overview.mine).toBeNull();
  });

  it("creates a private room, refuses a second while open, enforces invite-only view and entry, and moves no one on allow", async () => {
    const anaCookie = await signIn("anashop1");
    const bobCookie = await signIn("bobshop1");
    const carlCookie = await signIn("carlshop1");

    let meetingCalls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      meetingCalls += 1;
      return new Response(JSON.stringify({ success: true, data: { id: `mtg-ana-${meetingCalls}` } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    // Ana creates a private room inviting Bob (Carl is not invited).
    const createRes = await apiPost(
      "/api/rooms/private",
      { name: "Ana Family", areaCode: "m4s1c3", invitees: ["bobshop1"] },
      anaCookie,
    );
    expect(createRes.status).toBe(200);
    const created = (await createRes.json()) as {
      ok: true;
      room: { key: string; name: string; privateRoom: { area: { code: string; label: string } } };
    };
    expect(created.ok).toBe(true);
    expect(created.room.name).toBe("Ana Family");
    expect(created.room.privateRoom.area).toMatchObject({ code: "M4S", label: "M4S 1C3" });
    expect(meetingCalls).toBe(1);
    const roomId = created.room.key;

    // A second create by Ana while the room is open is refused with the end time and existing room card target.
    const secondRes = await apiPost(
      "/api/rooms/private",
      { name: "Second Room", areaCode: "94103", invitees: [] },
      anaCookie,
    );
    expect(secondRes.status).toBe(409);
    const secondJson = (await secondRes.json()) as { ok: false; field?: string; existingRoomId?: string; message: string };
    expect(secondJson.field).toBe("existing");
    expect(secondJson.existingRoomId).toBe(roomId);
    expect(secondJson.message).toMatch(/^You already have a private room open\. It ends at /);
    expect(meetingCalls).toBe(1);

    // Carl (non-invitee) sees ONLY { key, invitedOnly: true, creator } and is refused on direct POST /api/rooms/enter.
    const carlRoomsRes = await apiGet("/api/rooms", carlCookie);
    const carlOverview = (await carlRoomsRes.json()) as { rooms: RoomOverviewItem[] };
    const carlCard = carlOverview.rooms.find((r) => r.key === roomId);
    expect(carlCard).toEqual({ key: roomId, invitedOnly: true, creator: "anashop1" });

    const carlEnter = await apiPost("/api/rooms/enter", { room: roomId }, carlCookie);
    expect(carlEnter.status).toBe(403);
    expect(await carlEnter.json()).toMatchObject({
      ok: false,
      message: "Invite only: ask anashop1 to add your username.",
    });

    // Bob (invitee) sees the full card and enters.
    const bobRoomsRes = await apiGet("/api/rooms", bobCookie);
    const bobOverview = (await bobRoomsRes.json()) as { rooms: RoomOverviewItem[] };
    const bobCard = bobOverview.rooms.find((r) => r.key === roomId);
    expect(bobCard && !isInvitedOnlyRoom(bobCard)).toBe(true);

    const bobEnter = await apiPost("/api/rooms/enter", { room: roomId }, bobCookie);
    expect(bobEnter.status).toBe(200);

    // Carl joins fixed room "north", then Ana adds Carl to her private room allowlist: Carl is NOT moved out of "north".
    await apiPost("/api/rooms/enter", { room: "north" }, carlCookie);
    const allowRes = await apiPost("/api/rooms/private/allow", { roomId, username: "carlshop1" }, anaCookie);
    expect(allowRes.status).toBe(200);
    expect(await allowRes.json()).toEqual({ ok: true, username: "carlshop1" });

    const carlAfterAllow = (await (await apiGet("/api/rooms", carlCookie)).json()) as {
      mine: { key: string } | null;
      rooms: RoomOverviewItem[];
    };
    expect(carlAfterAllow.mine?.key).toBe("north");
    const carlFullCard = carlAfterAllow.rooms.find((r) => r.key === roomId);
    expect(carlFullCard && !isInvitedOnlyRoom(carlFullCard) && carlFullCard.name === "Ana Family").toBe(true);
  });

  it("reuses the creator's saved meeting id on a second private room after the first hour ends", async () => {
    const r = env.Registry.getByName("reuse-meeting-test");
    const t0 = 10_000_000;
    const area = { code: "M5V", label: "M5V 2T6", lat: 43.6384, lng: -79.4043 };

    expect(await r.meetingFor("creator1")).toBeNull();
    const first = await r.createPrivateRoom("creator1", "First Room", area, [], "mtg-fixed-1", t0);
    expect(first.ok).toBe(true);
    expect(await r.meetingFor("creator1")).toBe("mtg-fixed-1");

    const end1 = roomEndsAt(t0);
    // After the first room's hour ends, the saved meeting id is still there and a second room can be created.
    expect(await r.meetingFor("creator1")).toBe("mtg-fixed-1");
    const second = await r.createPrivateRoom("creator1", "Second Room", area, [], "mtg-fixed-1", end1 + 1);
    expect(second.ok).toBe(true);
    expect(await r.meetingFor("creator1")).toBe("mtg-fixed-1");
  });

  it("refuses a checked-out creator before calling RealtimeKit createMeeting", async () => {
    const cookie = await signIn("chkuser1");
    const r = env.Registry.getByName("main");
    const now = Date.now();
    await r.enterRoom("chkuser1", "downtown", now);
    await r.checkoutInRoom("chkuser1", "VM-CHK001", "1 × Milk", 649, now);

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const res = await apiPost("/api/rooms/private", { name: "Blocked Room", areaCode: "M5V 2T6", invitees: [] }, cookie);
    expect(res.status).toBe(409);
    const json = (await res.json()) as { ok: false; message: string };
    expect(json.message).toMatch(/^You checked out in Toronto Downtown\. You can join another room after /);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses late entry to a private room during Last_Call with its end time", async () => {
    const cookie = await signIn("lateuser1");
    const r = env.Registry.getByName("main");
    const now = Date.now();
    const area = { code: "M5V", label: "M5V 2T6", lat: 43.6384, lng: -79.4043 };
    // Create a private room started 55 minutes ago so it is currently in Last_Call (5 min left).
    const created = await r.createPrivateRoom("hostlate1", "Late Room", area, ["lateuser1"], "mtg-late", now - 55 * 60_000);
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const res = await apiPost("/api/rooms/enter", { room: created.room.key }, cookie);
    expect(res.status).toBe(409);
    const json = (await res.json()) as { ok: false; message: string };
    expect(json.message).toMatch(/Late Room takes no new neighbors in the last 10 minutes of its hour\. It ends at /);
  });
});
