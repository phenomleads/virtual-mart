// Worker route tests for unified Public and Private rooms (Toronto & San Francisco).
import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ADDRESS_REQUIRED_FOR_ROOM_REFUSAL,
  CURATED_AREA_REFUSAL,
  isInvitedOnlyRoom,
  ROOM_INVITEES_REFUSAL,
  ROOM_MEETING_FAILED_REFUSAL,
  ROOM_NAME_REFUSAL,
  roomEndsAt,
  type CityId,
  type RoomOverviewItem,
} from "../../src/shared/rooms";
import { TEST_ADMIN_TOKEN, TEST_SITE_PASSWORD } from "./apply-migrations";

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

async function saveAddress(cookie: string, city: CityId, postalCode: string, hubCode?: string): Promise<void> {
  const res = await apiPost(
    "/api/profile/address",
    {
      city,
      street: city === "toronto" ? "123 Queen St W, Apt 4B" : "450 Hayes St, Apt 2A",
      postalCode,
      ...(hubCode ? { hubCode } : {}),
    },
    cookie,
  );
  expect(res.status).toBe(200);
  await res.json();
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("public and private room routes (Toronto & San Francisco)", () => {
  it("each room create/allow route answers 401 without a session", async () => {
    const c0 = await apiPost("/api/rooms/public", { areaCode: "M5V" });
    expect(c0.status).toBe(401);
    await c0.text();

    const c1 = await apiPost("/api/rooms/private", { name: "Ana Room", areaCode: "M5V", invitees: [] });
    expect(c1.status).toBe(401);
    await c1.text();

    const c2 = await apiPost("/api/rooms/private/allow", { roomId: "p_anashop1_1000", username: "bobshop1" });
    expect(c2.status).toBe(401);
    await c2.text();
  });

  it("validates curated area codes, room names, and max 4 invitees", async () => {
    const cookie = await signIn("valuser1");

    const badPub = await apiPost("/api/rooms/public", { areaCode: "H2X" }, cookie);
    expect(badPub.status).toBe(400);
    expect(await badPub.json()).toEqual({ ok: false, field: "areaCode", message: CURATED_AREA_REFUSAL });

    const badName = await apiPost("/api/rooms/private", { name: "ab", areaCode: "M5V", invitees: [] }, cookie);
    expect(badName.status).toBe(400);
    expect(await badName.json()).toEqual({ ok: false, field: "name", message: ROOM_NAME_REFUSAL });

    const badCode = await apiPost("/api/rooms/private", { name: "Sunny Room", areaCode: "W1A", invitees: [] }, cookie);
    expect(badCode.status).toBe(400);
    expect(await badCode.json()).toEqual({ ok: false, field: "areaCode", message: CURATED_AREA_REFUSAL });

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

  it("requires a saved delivery address, suggests closest hub for 3/6-char CA & US codes, and enforces hub/city alignment", async () => {
    const cookie = await signIn("addrguard1");

    // Room routes require saving an address first.
    const noAddrPub = await apiPost("/api/rooms/public", { areaCode: "M5V" }, cookie);
    expect(noAddrPub.status).toBe(409);
    expect(await noAddrPub.json()).toEqual({ ok: false, field: "address", message: ADDRESS_REQUIRED_FOR_ROOM_REFUSAL });

    // Closest hub accepts both 3-char FSA ("m4s") and 6-char postal ("m5h 2m9"), and rejects distant Ottawa ("K1A") or wrong-country ZIP.
    const sug3 = await apiPost("/api/profile/suggest-hub", { city: "toronto", postalCode: "m5h" }, cookie);
    expect(sug3.status).toBe(200);
    expect(await sug3.json()).toMatchObject({ ok: true, postalCode: "M5H", closestHubCode: "M5V" });

    const sug6 = await apiPost("/api/profile/suggest-hub", { city: "toronto", postalCode: "m5h2m9" }, cookie);
    expect(sug6.status).toBe(200);
    expect(await sug6.json()).toMatchObject({ ok: true, postalCode: "M5H 2M9", closestHubCode: "M5V" });

    const ottawa = await apiPost("/api/profile/suggest-hub", { city: "toronto", postalCode: "K1A 0A9" }, cookie);
    expect(ottawa.status).toBe(400);
    await ottawa.text();

    const wrongCountry = await apiPost("/api/profile/suggest-hub", { city: "toronto", postalCode: "94102" }, cookie);
    expect(wrongCountry.status).toBe(400);
    await wrongCountry.text();

    // Save Toronto M5V address -> starting SF room or M1P room is refused!
    await saveAddress(cookie, "toronto", "M5H 2M9", "M5V");
    const wrongCity = await apiPost("/api/rooms/public", { areaCode: "94103" }, cookie);
    expect(wrongCity.status).toBe(409);
    expect(await wrongCity.json()).toMatchObject({ ok: false, field: "areaCode" });

    const wrongHub = await apiPost("/api/rooms/public", { areaCode: "M1P" }, cookie);
    expect(wrongHub.status).toBe(409);
    expect(await wrongHub.json()).toMatchObject({ ok: false, field: "areaCode" });

    // Admin endpoint includes the user's saved address and allergies.
    const adminRes = await exports.default.fetch("https://example.com/api/admin/users", {
      headers: { authorization: `Bearer ${TEST_ADMIN_TOKEN}` },
    });
    expect(adminRes.status).toBe(200);
    const adminJson = (await adminRes.json()) as { users: { username: string; address: { hubCode: string } | null }[] };
    expect(adminJson.users.find((u) => u.username === "addrguard1")?.address?.hubCode).toBe("M5V");
  });

  it("makes no room when RealtimeKit meeting creation fails", async () => {
    const cookie = await signIn("failuser1");
    await saveAddress(cookie, "san-francisco", "94102", "94103");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, errors: ["boom"] }), { status: 500 }),
    );

    const res = await apiPost("/api/rooms/public", { areaCode: "94103" }, cookie);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, field: null, message: ROOM_MEETING_FAILED_REFUSAL });

    const roomsRes = await apiGet("/api/rooms", cookie);
    const overview = (await roomsRes.json()) as { mine: unknown; rooms: RoomOverviewItem[] };
    expect(overview.mine).toBeNull();
  });

  it("enforces 10 km duplicate guard on public rooms while leaving private rooms unrestricted", async () => {
    const anaCookie = await signIn("anashop1");
    const bobCookie = await signIn("bobshop1");
    const carlCookie = await signIn("carlshop1");
    await saveAddress(anaCookie, "san-francisco", "94102", "94103");
    await saveAddress(bobCookie, "san-francisco", "94122", "94122");
    await saveAddress(carlCookie, "san-francisco", "94110", "94110");

    let meetingCalls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      meetingCalls += 1;
      return new Response(JSON.stringify({ success: true, data: { id: `mtg-call-${meetingCalls}` } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    // 1. Ana starts a public room in San Francisco SoMa (94103).
    const pub1Res = await apiPost("/api/rooms/public", { areaCode: "94103" }, anaCookie);
    expect(pub1Res.status).toBe(200);
    const pub1 = (await pub1Res.json()) as { ok: true; room: { key: string; name: string; area: { code: string; city: string } } };
    expect(pub1.room.name).toBe("SoMa (94103)");
    expect(pub1.room.area).toMatchObject({ code: "94103", city: "san-francisco" });
    expect(meetingCalls).toBe(1);

    // 2. Bob tries to start a public room in Sunset District (94122, 6.5 km away) -> refused with existingRoomId, zero extra fetch!
    const pubDup = await apiPost("/api/rooms/public", { areaCode: "94122" }, bobCookie);
    expect(pubDup.status).toBe(409);
    const pubDupJson = (await pubDup.json()) as { ok: false; field?: string; existingRoomId?: string; message: string };
    expect(pubDupJson.field).toBe("existing");
    expect(pubDupJson.existingRoomId).toBe(pub1.room.key);
    expect(pubDupJson.message).toMatch(/SoMa \(94103\) is already open nearby/);
    expect(meetingCalls).toBe(1);

    // 3. Bob starts a PRIVATE room in 94122 (no 10 km restriction on private rooms) inviting Ana!
    const privRes = await apiPost("/api/rooms/private", { name: "Sunset Friends", areaCode: "94122", invitees: ["anashop1"] }, bobCookie);
    expect(privRes.status).toBe(200);
    const priv = (await privRes.json()) as { ok: true; room: { key: string; name: string; privateRoom: { area: { code: string; city: string } } } };
    expect(priv.room.name).toBe("Sunset Friends");
    expect(priv.room.privateRoom.area).toMatchObject({ code: "94122", city: "san-francisco" });
    expect(meetingCalls).toBe(2);

    // 4. Second private room by Bob while open is refused with existingRoomId.
    const secondPriv = await apiPost("/api/rooms/private", { name: "Second Room", areaCode: "94122", invitees: [] }, bobCookie);
    expect(secondPriv.status).toBe(409);
    expect(await secondPriv.json()).toMatchObject({ ok: false, field: "existing", existingRoomId: priv.room.key });

    // 5. Carl (non-invitee) does NOT see Bob's private room at all in /api/rooms and cannot enter it (403).
    const carlRooms = (await (await apiGet("/api/rooms", carlCookie)).json()) as { rooms: RoomOverviewItem[] };
    expect(carlRooms.rooms.find((r) => r.key === priv.room.key)).toBeUndefined();
    const carlEnterPriv = await apiPost("/api/rooms/enter", { room: priv.room.key }, carlCookie);
    expect(carlEnterPriv.status).toBe(403);

    // 6. Carl enters Ana's public room, then Bob invites Carl to his private room: Carl stays in Ana's public room and now sees Bob's room.
    expect((await apiPost("/api/rooms/enter", { room: pub1.room.key }, carlCookie)).status).toBe(200);
    expect((await apiPost("/api/rooms/private/allow", { roomId: priv.room.key, username: "carlshop1" }, bobCookie)).status).toBe(200);
    const carlAfter = (await (await apiGet("/api/rooms", carlCookie)).json()) as { mine: { key: string } | null; rooms: RoomOverviewItem[] };
    expect(carlAfter.mine?.key).toBe(pub1.room.key);
    const carlPrivCard = carlAfter.rooms.find((r) => r.key === priv.room.key);
    expect(carlPrivCard && !isInvitedOnlyRoom(carlPrivCard) && carlPrivCard.name === "Sunset Friends").toBe(true);

    // 7. Deleting Bob via admin delete purges Bob's private room so no ghost room remains.
    const delRes = await exports.default.fetch("https://example.com/api/admin/users/delete", {
      method: "POST",
      headers: {
        authorization: `Bearer ${TEST_ADMIN_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ usernames: ["bobshop1"] }),
    });
    expect(delRes.status).toBe(200);
    await delRes.json();
    const carlAfterDelete = (await (await apiGet("/api/rooms", carlCookie)).json()) as { rooms: RoomOverviewItem[] };
    expect(carlAfterDelete.rooms.find((r) => r.key === priv.room.key)).toBeUndefined();
  });

  it("reuses saved meeting ids for both curated public areas and private creators across hours", async () => {
    const r = env.Registry.getByName("reuse-meeting-test");
    const t0 = 10_000_000;
    const area = { code: "M5V", label: "Downtown Toronto (M5V)", city: "toronto" as const, lat: 43.6384, lng: -79.4043 };

    expect(await r.areaMeetingFor("M5V")).toBeNull();
    const p1 = await r.createPublicRoom("creator1", area.label, area, "mtg-area-m5v", t0);
    expect(p1.ok).toBe(true);
    expect(await r.areaMeetingFor("M5V")).toBe("mtg-area-m5v");

    const end1 = roomEndsAt(t0);
    const p2 = await r.createPublicRoom("creator1", area.label, area, "mtg-area-m5v", end1 + 1);
    expect(p2.ok).toBe(true);
    expect(await r.areaMeetingFor("M5V")).toBe("mtg-area-m5v");

    expect(await r.meetingFor("creator2")).toBeNull();
    const pr1 = await r.createPrivateRoom("creator2", "First Room", area, [], "mtg-fixed-1", t0);
    expect(pr1.ok).toBe(true);
    expect(await r.meetingFor("creator2")).toBe("mtg-fixed-1");
    const pr2 = await r.createPrivateRoom("creator2", "Second Room", area, [], "mtg-fixed-1", end1 + 1);
    expect(pr2.ok).toBe(true);
  });

  it("refuses a checked-out creator before calling RealtimeKit createMeeting", async () => {
    const cookie = await signIn("chkuser1");
    await saveAddress(cookie, "toronto", "M5H 2M9", "M5V");
    const r = env.Registry.getByName("main");
    const now = Date.now();
    const m2n = { code: "M2N", label: "North York (M2N)", city: "toronto" as const, lat: 43.7674, lng: -79.411 };
    const created = await r.createPublicRoom("chkuser1", m2n.label, m2n, "mtg-m2n", now);
    expect(created.ok).toBe(true);
    await r.checkoutInRoom("chkuser1", "VM-CHK001", "1 × Milk", 649, now);

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const res = await apiPost("/api/rooms/private", { name: "Blocked Room", areaCode: "M5V", invitees: [] }, cookie);
    expect(res.status).toBe(409);
    const json = (await res.json()) as { ok: false; message: string };
    expect(json.message).toMatch(/^You checked out in North York \(M2N\)\. You can join another room after /);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses late entry to a private room during Last_Call with its end time", async () => {
    const cookie = await signIn("lateuser1");
    await saveAddress(cookie, "toronto", "M5H 2M9", "M5V");
    const r = env.Registry.getByName("main");
    const now = Date.now();
    const area = { code: "M5V", label: "Downtown Toronto (M5V)", city: "toronto" as const, lat: 43.6384, lng: -79.4043 };
    const created = await r.createPrivateRoom("hostlate1", "Late Room", area, ["lateuser1"], "mtg-late", now - 55 * 60_000);
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const res = await apiPost("/api/rooms/enter", { room: created.room.key }, cookie);
    expect(res.status).toBe(409);
    const json = (await res.json()) as { ok: false; message: string };
    expect(json.message).toMatch(/Late Room takes no new neighbors in the last 10 minutes of its hour\. It ends at /);
  });
});
