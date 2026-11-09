// Shared room deliveries (phase 2 Addendum A items 5, 11; replaces the open group deliveries of
// Requirement 9), inside the Workers runtime.
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { ROOM_HOUR_MS } from "../../src/shared/rooms";

let instance = 0;
const registry = () => env.Registry.getByName(`delivery-test-${instance++}`);

describe("room deliveries", () => {
  it("splits $10.00 among the orders of the hour, in checkout order, and is final when the hour ends", async () => {
    const r = registry();
    for (const who of ["anna1234", "bobby123", "carla123"]) await r.enterRoom(who, "north", 0);
    const a = await r.checkoutInRoom("anna1234", "VM-AAAAAA", "1 × Milk", 499, 10);
    if (!a.ok) throw new Error("checkout refused");
    expect(a.shareNowCents).toBe(1000); // alone so far: the whole fee (item 11)
    await r.checkoutInRoom("bobby123", "VM-BBBBBB", "1 × Milk", 499, 20);
    await r.checkoutInRoom("carla123", "VM-CCCCCC", "1 × Milk", 499, 30);
    const id = a.room.hourId;
    expect(await r.hourShares([id], "anna1234", 40)).toEqual({ [id]: { orders: 3, final: false, shareCents: 334, endsAt: ROOM_HOUR_MS } });
    expect((await r.hourShares([id], "carla123", 40))[id]?.shareCents).toBe(333);
    expect((await r.hourShares([id], "bobby123", ROOM_HOUR_MS))[id]).toMatchObject({ final: true, shareCents: 333 });
  });

  it("a shopper alone in the room pays $10.00 unless a neighbor checks out in time", async () => {
    const r = registry();
    await r.enterRoom("anna1234", "east", 0);
    const a = await r.checkoutInRoom("anna1234", "VM-AAAAAA", "1 × Milk", 499, 1);
    if (!a.ok) throw new Error("checkout refused");
    expect((await r.hourShares([a.room.hourId], "anna1234", ROOM_HOUR_MS))[a.room.hourId]).toMatchObject({ orders: 1, final: true, shareCents: 1000 });
  });
});
