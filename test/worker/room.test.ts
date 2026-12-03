// Public neighborhood rooms in Registry (Toronto & San Francisco): 10 km duplicate guard,
// max 5 people, 10-minute last call, checkout lock, shared log, and tab counting.
import { env } from "cloudflare:workers";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isInvitedOnlyRoom, ROOM_HOUR_MS, ROOM_LAST_CALL_MS, ROOM_MAX_PEOPLE, roomEndsAt, type PublicRoomId, type RoomArea } from "../../src/shared/rooms";

let instance = 0;
const registry = () => env.Registry.getByName(`room-test-${instance++}`);
const T0 = 1_000_000;
const END = roomEndsAt(T0);

const M5V: RoomArea = { code: "M5V", label: "Downtown Toronto (M5V)", city: "toronto", lat: 43.6384, lng: -79.4043 };
const M4E: RoomArea = { code: "M4E", label: "The Beaches (M4E)", city: "toronto", lat: 43.6777, lng: -79.2945 }; // 9.9 km from M5V
const M2N: RoomArea = { code: "M2N", label: "North York (M2N)", city: "toronto", lat: 43.7674, lng: -79.411 }; // 14.4 km from M5V
const M1P: RoomArea = { code: "M1P", label: "Scarborough (M1P)", city: "toronto", lat: 43.7622, lng: -79.2702 }; // 17.5 km from M5V
const SF_SOMA: RoomArea = { code: "94103", label: "SoMa (94103)", city: "san-francisco", lat: 37.773, lng: -122.4113 };
const SF_SUNSET: RoomArea = { code: "94122", label: "Sunset District (94122)", city: "san-francisco", lat: 37.7605, lng: -122.4839 }; // 6.5 km from 94103

describe("public neighborhood rooms", () => {
  it("starts with no preloaded empty rooms; creating a public room starts the hour and lets others join", async () => {
    const r = registry();
    expect((await r.roomsOverview("anna1234", T0)).rooms).toEqual([]);

    const a = await r.createPublicRoom("anna1234", M5V.label, M5V, "mtg-m5v", T0);
    expect(a).toMatchObject({ ok: true, room: { name: "Downtown Toronto (M5V)", endsAt: END, checkedOut: false, kind: "public" } });
    if (!a.ok) return;

    const b = await r.enterRoom("bobby123", a.room.key, T0 + 60_000);
    expect(b.ok && b.room.hourId === a.room.hourId).toBe(true);
    const view = (await r.roomsOverview("carla123", T0 + 60_000)).rooms.find((x) => x.key === a.room.key);
    expect(view).toMatchObject({ people: 2, open: true, endsAt: END });
  });

  it("blocks duplicate public rooms in the same area or within 10 km, while allowing areas > 10 km apart", async () => {
    const r = registry();
    const first = await r.createPublicRoom("anna1234", M5V.label, M5V, "mtg-m5v", T0);
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    // Same postal code refused
    const same = await r.createPublicRoom("bobby123", M5V.label, M5V, "mtg-m5v", T0 + 1000);
    expect(same).toMatchObject({ ok: false, reason: "nearby_open", existingRoomId: first.room.key, distanceKm: 0 });

    // M4E is 9.9 km from M5V -> refused within 10 km
    const close = await r.createPublicRoom("bobby123", M4E.label, M4E, "mtg-m4e", T0 + 2000);
    expect(close).toMatchObject({ ok: false, reason: "nearby_open", existingRoomId: first.room.key });
    expect(!close.ok && close.reason === "nearby_open" && close.distanceKm <= 10).toBe(true);

    // M2N is 14.4 km from M5V -> allowed!
    const far = await r.createPublicRoom("bobby123", M2N.label, M2N, "mtg-m2n", T0 + 3000);
    expect(far.ok).toBe(true);

    // San Francisco: 94103 blocks 94122 (6.5 km apart)
    const sf1 = await r.createPublicRoom("carla123", SF_SOMA.label, SF_SOMA, "mtg-94103", T0 + 4000);
    expect(sf1.ok).toBe(true);
    const sf2 = await r.createPublicRoom("david123", SF_SUNSET.label, SF_SUNSET, "mtg-94122", T0 + 5000);
    expect(sf2).toMatchObject({ ok: false, reason: "nearby_open", existingName: SF_SOMA.label });

    // After M5V's hour ends, a new M5V public room can open
    const later = await r.createPublicRoom("elena123", M5V.label, M5V, "mtg-m5v", END);
    expect(later.ok).toBe(true);
  });

  it("splits the $10.00 among orders placed in the hour, not people in the room; tentative until the hour ends", async () => {
    // User rule (2026-12-01): a member who never orders does not make anyone's delivery cheaper.
    const r = registry();
    const created = await r.createPublicRoom("anna1234", M5V.label, M5V, "mtg-m5v", T0);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect((await r.enterRoom("bobby123", created.room.key, T0 + 1)).ok).toBe(true);
    const hour = created.room.hourId;

    // Two people in the room, one order: anna's share stays $10.00, tentative, then final at the hour end.
    const a = await r.checkoutInRoom("anna1234", "VM-AAAAAA", "1 × Roma Tomatoes", 299, T0 + 10);
    expect(a).toMatchObject({ ok: true, shareNowCents: 1000, orders: 1 });
    expect((await r.hourShares([hour], "anna1234", T0 + 20))[hour]).toMatchObject({ orders: 1, final: false, shareCents: 1000 });

    // A second order before the end: both shares drop to $5.00, still tentative.
    expect(await r.checkoutInRoom("bobby123", "VM-BBBBBB", "1 × Milk", 499, T0 + 30)).toMatchObject({ ok: true, orders: 2 });
    expect((await r.hourShares([hour], "anna1234", T0 + 40))[hour]).toMatchObject({ orders: 2, final: false, shareCents: 500 });
    expect((await r.hourShares([hour], "bobby123", T0 + 40))[hour]).toMatchObject({ orders: 2, final: false, shareCents: 500 });

    // At the hour end both are final at $5.00.
    expect((await r.hourShares([hour], "anna1234", END))[hour]).toMatchObject({ orders: 2, final: true, shareCents: 500 });
    expect((await r.hourShares([hour], "bobby123", END))[hour]).toMatchObject({ orders: 2, final: true, shareCents: 500 });
  });

  it("keeps a lone order at $10.00 final when the other member never orders", async () => {
    const r = registry();
    const created = await r.createPublicRoom("carla123", M5V.label, M5V, "mtg-m5v", T0);
    if (!created.ok) throw new Error("room not created");
    expect((await r.enterRoom("david123", created.room.key, T0 + 1)).ok).toBe(true);
    await r.checkoutInRoom("carla123", "VM-CCCCCC", "1 × Roma Tomatoes", 299, T0 + 10);
    expect((await r.hourShares([created.room.hourId], "carla123", END))[created.room.hourId]).toMatchObject({ orders: 1, final: true, shareCents: 1000 });
  });

  it(`takes at most ${ROOM_MAX_PEOPLE}, also when they ask at the same moment`, async () => {
    const r = registry();
    const created = await r.createPublicRoom("shopper0x", M5V.label, M5V, "mtg-m5v", T0);
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const results = await Promise.all(
      Array.from({ length: ROOM_MAX_PEOPLE + 2 }, (_, i) => r.enterRoom(`shopper${i + 1}x`, created.room.key, T0 + 1)),
    );
    expect(results.filter((x) => x.ok)).toHaveLength(ROOM_MAX_PEOPLE - 1);
    expect(results.find((x) => !x.ok)).toMatchObject({ ok: false, reason: "full", reopensAt: END });
  });

  it("takes no new people in the last 10 minutes, and expires cleanly at END", async () => {
    const r = registry();
    const created = await r.createPublicRoom("anna1234", M1P.label, M1P, "mtg-m1p", T0);
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(await r.enterRoom("bobby123", created.room.key, END - ROOM_LAST_CALL_MS + 1)).toMatchObject({
      ok: false,
      reason: "last_call",
      reopensAt: END,
    });
    // At END, the room has expired so it disappears from overview and anna1234 has no active room.
    const ov = await r.roomsOverview("anna1234", END);
    expect(ov.mine).toBeNull();
    expect(ov.rooms).toEqual([]);
  });

  it("leaving before checkout frees the place; after checkout the place is held and orders are final", async () => {
    const r = registry();
    const created = await r.createPublicRoom("anna1234", M5V.label, M5V, "mtg-m5v", T0);
    const other = await r.createPublicRoom("bobby123", M2N.label, M2N, "mtg-m2n", T0 + 1);
    expect(created.ok && other.ok).toBe(true);
    if (!created.ok || !other.ok) return;

    expect(await r.leaveRoom("anna1234", T0 + 2)).toBe(true);
    const dt = (await r.roomsOverview("anna1234", T0 + 3)).rooms.find((x) => x.key === created.room.key);
    expect(dt && !isInvitedOnlyRoom(dt) ? dt.people : -1).toBe(0);

    await r.enterRoom("anna1234", created.room.key, T0 + 4);
    expect(await r.checkoutInRoom("anna1234", "VM-AAAAAA", "2 × Roma Tomatoes", 698, T0 + 5)).toMatchObject({
      ok: true,
      orders: 1,
      shareNowCents: 1000,
    });
    expect(await r.leaveRoom("anna1234", T0 + 6)).toBe(false);
    expect(await r.enterRoom("anna1234", other.room.key, T0 + 7)).toMatchObject({ ok: false, reason: "checked_out" });
    expect(await r.checkoutInRoom("anna1234", "VM-BBBBBB", "1 × Milk", 499, T0 + 8)).toEqual({ ok: false, reason: "checked_out" });
    expect(await r.checkoutInRoom("nobody12", "VM-CCCCCC", "1 × Milk", 499, T0 + 8)).toEqual({ ok: false, reason: "no_room" });
  });

  it("everyone in the room sees the members and their orders; moving rooms leaves the old one", async () => {
    const r = registry();
    const r1 = await r.createPublicRoom("anna1234", M5V.label, M5V, "mtg-m5v", T0);
    const r2 = await r.createPublicRoom("carla123", M2N.label, M2N, "mtg-m2n", T0 + 1);
    expect(r1.ok && r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;

    await r.enterRoom("bobby123", r1.room.key, T0 + 2);
    await r.checkoutInRoom("anna1234", "VM-AAAAAA", "2 × Roma Tomatoes", 698, T0 + 3);
    const d = await r.roomDetail("bobby123", T0 + 4);
    expect(d?.members).toEqual([
      { username: "anna1234", checkedOut: true, items: "2 × Roma Tomatoes", itemsCents: 698 },
      { username: "bobby123", checkedOut: false, items: null, itemsCents: null },
    ]);
    expect(d?.shareNowCents).toBe(500);
    expect(await r.enterRoom("bobby123", r2.room.key, T0 + 5)).toMatchObject({ ok: true, room: { key: r2.room.key } });
    expect((await r.roomDetail("anna1234", T0 + 6))?.members.map((m) => m.username)).toEqual(["anna1234"]);
  });

  it("keeps a shared log of what members said, only during the room's hour", async () => {
    const r = registry();
    const created = await r.createPublicRoom("anna1234", M1P.label, M1P, "mtg-m1p", T0);
    expect(created.ok).toBe(true);
    expect(await r.appendRoomLine("anna1234", "  hello   neighbors ", T0 + 1)).toBe(true);
    expect(await r.appendRoomLine("outsider1", "hi", T0 + 2)).toBe(false);
    expect((await r.roomDetail("anna1234", T0 + 3))?.log).toEqual([{ at: T0 + 1, who: "anna1234", text: "hello neighbors" }]);
    expect(await r.appendRoomLine("anna1234", "too late", END)).toBe(false);
  });

  it(`Property: no public room lasts past its hour or holds more than ${ROOM_MAX_PEOPLE}; each hour's orders split exactly $10.00`, async () => {
    const AREAS = [M5V, M2N, M1P, SF_SOMA] as const;
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            op: fc.constantFrom("create", "enter", "leave", "checkout"),
            who: fc.integer({ min: 0, max: 9 }),
            areaIdx: fc.integer({ min: 0, max: AREAS.length - 1 }),
            dt: fc.integer({ min: 1, max: 12 * 60_000 }),
          }),
          { minLength: 1, maxLength: 35 },
        ),
        async (events) => {
          const r = registry();
          const payers = new Map<string, Set<string>>();
          const createdIds: PublicRoomId[] = [];
          let now = T0;
          for (const e of events) {
            now += e.dt;
            const who = `shopper${e.who}x`;
            const area = AREAS[e.areaIdx] ?? M5V;
            if (e.op === "create") {
              const res = await r.createPublicRoom(who, area.label, area, `mtg-${area.code}`, now);
              if (res.ok) createdIds.push(res.room.key as PublicRoomId);
            } else if (e.op === "enter" && createdIds.length > 0) {
              const id = createdIds[e.areaIdx % createdIds.length];
              if (id) await r.enterRoom(who, id, now);
            } else if (e.op === "leave") {
              await r.leaveRoom(who, now);
            } else if (e.op === "checkout") {
              const res = await r.checkoutInRoom(who, `VM-${e.who}`, "1 × Milk", 499, now);
              if (res.ok) payers.set(res.room.hourId, (payers.get(res.room.hourId) ?? new Set()).add(who));
            }
            const { rooms } = await r.roomsOverview(who, now);
            expect(
              rooms.every(
                (v) =>
                  isInvitedOnlyRoom(v) ||
                  (v.people <= ROOM_MAX_PEOPLE && (v.endsAt === null || v.endsAt - now <= ROOM_HOUR_MS)),
              ),
            ).toBe(true);
          }
          for (const [id, names] of payers) {
            const shares = await Promise.all([...names].map(async (n) => (await r.hourShares([id], n, now))[id]));
            expect(shares.every((s) => s?.orders === names.size)).toBe(true);
            expect(shares.reduce((sum, s) => sum + (s?.shareCents ?? 0), 0)).toBe(1000);
          }
        },
      ),
      { numRuns: 20 },
    );
  });
});

describe("tab counting (Requirement 1.6)", () => {
  it("counts open tabs across usernames and ignores rows older than 2 hours", async () => {
    const r = env.Registry.getByName("tabs-test");
    await r.reportTabs("ggggggg1", 1, 1_000);
    await r.reportTabs("hhhhhhh1", 1, 1_000);
    expect(await r.totalTabs(2_000)).toBe(2);
    await r.reportTabs("ggggggg1", 0, 3_000);
    expect(await r.totalTabs(4_000)).toBe(1);
    expect(await r.totalTabs(1_000 + 2 * 60 * 60 * 1000 + 1)).toBe(0);
  });
});
