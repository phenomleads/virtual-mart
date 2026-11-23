// Neighborhood rooms in the Registry (phase 2 Addendum A, PRD01 D90) and tab counting (Requirement 1.6),
// inside the Workers runtime. Every answer is worked out from the `now` passed in, so time is simulated.
import { env } from "cloudflare:workers";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isInvitedOnlyRoom, ROOM_HOUR_MS, ROOM_KEYS, ROOM_LAST_CALL_MS, ROOM_MAX_PEOPLE, roomEndsAt } from "../../src/shared/rooms";

let instance = 0;
const registry = () => env.Registry.getByName(`room-test-${instance++}`);
const T0 = 1_000_000;
const END = roomEndsAt(T0); // the first hour in these tests ends here (a whole minute)

describe("neighborhood rooms (Addendum A)", () => {
  it("the first person starts the hour; others join the same hour", async () => {
    const r = registry();
    const a = await r.enterRoom("anna1234", "north", T0);
    expect(a).toMatchObject({ ok: true, room: { key: "north", name: "Toronto North", endsAt: END, checkedOut: false } });
    const b = await r.enterRoom("bobby123", "north", T0 + 60_000);
    expect(b.ok && a.ok && b.room.hourId === a.room.hourId).toBe(true);
    const view = (await r.roomsOverview("carla123", T0 + 60_000)).rooms.find((x) => x.key === "north");
    expect(view).toMatchObject({ people: 2, open: true, endsAt: END });
  });

  it(`takes at most ${ROOM_MAX_PEOPLE}, also when they ask at the same moment`, async () => {
    const r = registry();
    const results = await Promise.all(Array.from({ length: ROOM_MAX_PEOPLE + 3 }, (_, i) => r.enterRoom(`shopper${i}x`, "west", T0)));
    expect(results.filter((x) => x.ok)).toHaveLength(ROOM_MAX_PEOPLE);
    expect(results.find((x) => !x.ok)).toMatchObject({ ok: false, reason: "full", reopensAt: END });
  });

  it("takes no new people in the last 10 minutes, and reopens as a new hour", async () => {
    const r = registry();
    await r.enterRoom("anna1234", "east", T0);
    expect(await r.enterRoom("bobby123", "east", END - ROOM_LAST_CALL_MS + 1)).toMatchObject({ ok: false, reason: "last_call", reopensAt: END });
    const later = await r.enterRoom("bobby123", "east", END);
    expect(later).toMatchObject({ ok: true, room: { endsAt: roomEndsAt(END) } });
    // anna1234 did not check out: at the end of the hour she is no longer in a room (item 6).
    expect((await r.roomsOverview("anna1234", END)).mine).toBeNull();
  });

  it("leaving before checkout frees the place; after checkout the place is held and orders are final", async () => {
    const r = registry();
    await r.enterRoom("anna1234", "downtown", T0);
    expect(await r.leaveRoom("anna1234", T0 + 1)).toBe(true);
    const dt = (await r.roomsOverview("anna1234", T0 + 2)).rooms.find((x) => x.key === "downtown");
    expect(dt && !isInvitedOnlyRoom(dt) ? dt.people : -1).toBe(0);
    await r.enterRoom("anna1234", "downtown", T0 + 3);
    expect(await r.checkoutInRoom("anna1234", "VM-AAAAAA", "2 × Roma Tomatoes", 698, T0 + 4)).toMatchObject({ ok: true, orders: 1, shareNowCents: 1000 });
    expect(await r.leaveRoom("anna1234", T0 + 5)).toBe(false);
    expect(await r.enterRoom("anna1234", "north", T0 + 6)).toMatchObject({ ok: false, reason: "checked_out" });
    expect(await r.checkoutInRoom("anna1234", "VM-BBBBBB", "1 × Milk", 499, T0 + 7)).toEqual({ ok: false, reason: "checked_out" });
    expect(await r.checkoutInRoom("nobody12", "VM-CCCCCC", "1 × Milk", 499, T0 + 7)).toEqual({ ok: false, reason: "no_room" });
  });

  it("everyone in the room sees the members and their orders; moving rooms leaves the old one", async () => {
    const r = registry();
    await r.enterRoom("anna1234", "north", T0);
    await r.enterRoom("bobby123", "north", T0 + 1);
    await r.checkoutInRoom("anna1234", "VM-AAAAAA", "2 × Roma Tomatoes", 698, T0 + 2);
    const d = await r.roomDetail("bobby123", T0 + 3);
    expect(d?.members).toEqual([
      { username: "anna1234", checkedOut: true, items: "2 × Roma Tomatoes", itemsCents: 698 },
      { username: "bobby123", checkedOut: false, items: null, itemsCents: null },
    ]);
    expect(d?.shareNowCents).toBe(500); // bobby123 would pay half if he checked out now
    expect(await r.enterRoom("bobby123", "west", T0 + 4)).toMatchObject({ ok: true, room: { key: "west" } });
    expect((await r.roomDetail("anna1234", T0 + 5))?.members.map((m) => m.username)).toEqual(["anna1234"]);
  });

  it("keeps a shared log of what members said, only during the room's hour", async () => {
    const r = registry();
    await r.enterRoom("anna1234", "east", T0);
    expect(await r.appendRoomLine("anna1234", "  hello   neighbors ", T0 + 1)).toBe(true);
    expect(await r.appendRoomLine("outsider1", "hi", T0 + 2)).toBe(false);
    expect((await r.roomDetail("anna1234", T0 + 3))?.log).toEqual([{ at: T0 + 1, who: "anna1234", text: "hello neighbors" }]);
    expect(await r.appendRoomLine("anna1234", "too late", END)).toBe(false);
  });

  it(`Property: no room lasts past its hour or holds more than ${ROOM_MAX_PEOPLE}; each hour's orders split exactly $10.00`, async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({ op: fc.constantFrom("enter", "enter", "leave", "checkout"), who: fc.integer({ min: 0, max: 9 }), room: fc.constantFrom(...ROOM_KEYS), dt: fc.integer({ min: 0, max: 12 * 60_000 }) }),
          { minLength: 1, maxLength: 40 },
        ),
        async (events) => {
          const r = registry();
          const payers = new Map<string, Set<string>>(); // hour id -> who checked out in it
          let now = T0;
          for (const e of events) {
            now += e.dt;
            const who = `shopper${e.who}x`;
            if (e.op === "enter") await r.enterRoom(who, e.room, now);
            else if (e.op === "leave") await r.leaveRoom(who, now);
            else {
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
          // The shoppers who checked out in one hour pay exactly $10.00 between them.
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
