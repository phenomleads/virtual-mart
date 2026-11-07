import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { MAX_ROOM_PEOPLE, ROOM_RESERVATION_MS } from "../../src/server/registry";

describe("chat room admission (Requirement 10.12, 10.13)", () => {
  it("never admits more than 10, also when two ask at once with 9 inside", async () => {
    const registry = env.Registry.getByName("room-test");
    const [a, b] = await Promise.all([registry.reserveRoomSlot("aaaaaaa1", 9, 1_000), registry.reserveRoomSlot("bbbbbbb1", 9, 1_000)]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
  });

  it("refuses when the room already holds 10 and frees a slot after the reservation expires", async () => {
    const registry = env.Registry.getByName("room-test-2");
    expect(await registry.reserveRoomSlot("ccccccc1", MAX_ROOM_PEOPLE, 0)).toEqual({ ok: false, reason: "room_full" });
    expect(await registry.reserveRoomSlot("ddddddd1", MAX_ROOM_PEOPLE - 1, 0)).toEqual({ ok: true });
    expect(await registry.reserveRoomSlot("eeeeeee1", MAX_ROOM_PEOPLE - 1, 1)).toEqual({ ok: false, reason: "room_full" });
    expect(await registry.reserveRoomSlot("eeeeeee1", MAX_ROOM_PEOPLE - 1, ROOM_RESERVATION_MS + 1)).toEqual({ ok: true });
  });

  it("counts open tabs across usernames and ignores rows older than 2 hours (Requirement 1.6)", async () => {
    const registry = env.Registry.getByName("tabs-test");
    await registry.reportTabs("ggggggg1", 2, 1_000);
    await registry.reportTabs("hhhhhhh1", 1, 1_000);
    expect(await registry.totalTabs(2_000)).toBe(3);
    await registry.reportTabs("ggggggg1", 0, 3_000);
    expect(await registry.totalTabs(4_000)).toBe(1);
    expect(await registry.totalTabs(1_000 + 2 * 60 * 60 * 1000 + 1)).toBe(0);
  });

  it("asking again for yourself does not count you twice", async () => {
    const registry = env.Registry.getByName("room-test-3");
    expect(await registry.reserveRoomSlot("fffffff1", MAX_ROOM_PEOPLE - 1, 0)).toEqual({ ok: true });
    expect(await registry.reserveRoomSlot("fffffff1", MAX_ROOM_PEOPLE - 1, 5)).toEqual({ ok: true });
  });
});
