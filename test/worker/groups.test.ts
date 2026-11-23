// Shared room deliveries (public rooms in Toronto & San Francisco), inside the Workers runtime.
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { ROOM_HOUR_MS, type RoomArea } from "../../src/shared/rooms";

let instance = 0;
const registry = () => env.Registry.getByName(`delivery-test-${instance++}`);
const M2N: RoomArea = { code: "M2N", label: "North York (M2N)", city: "toronto", lat: 43.7674, lng: -79.411 };
const M1P: RoomArea = { code: "M1P", label: "Scarborough (M1P)", city: "toronto", lat: 43.7622, lng: -79.2702 };

describe("room deliveries", () => {
  it("splits $10.00 among the orders of the hour, in checkout order, and is final when the hour ends", async () => {
    const r = registry();
    const created = await r.createPublicRoom("anna1234", M2N.label, M2N, "mtg-m2n", 0);
    if (!created.ok) throw new Error("createPublicRoom refused");
    for (const who of ["bobby123", "carla123"]) await r.enterRoom(who, created.room.key, 0);
    const a = await r.checkoutInRoom("anna1234", "VM-AAAAAA", "1 × Milk", 499, 10);
    if (!a.ok) throw new Error("checkout refused");
    expect(a.shareNowCents).toBe(1000); // alone so far: the whole fee
    await r.checkoutInRoom("bobby123", "VM-BBBBBB", "1 × Milk", 499, 20);
    await r.checkoutInRoom("carla123", "VM-CCCCCC", "1 × Milk", 499, 30);
    const id = a.room.hourId;
    expect(await r.hourShares([id], "anna1234", 40)).toEqual({ [id]: { orders: 3, final: false, shareCents: 334, endsAt: ROOM_HOUR_MS } });
    expect((await r.hourShares([id], "carla123", 40))[id]?.shareCents).toBe(333);
    expect((await r.hourShares([id], "bobby123", ROOM_HOUR_MS))[id]).toMatchObject({ final: true, shareCents: 333 });
  });

  it("a shopper alone in the room pays $10.00 unless a neighbor checks out in time", async () => {
    const r = registry();
    const created = await r.createPublicRoom("anna1234", M1P.label, M1P, "mtg-m1p", 0);
    if (!created.ok) throw new Error("createPublicRoom refused");
    const a = await r.checkoutInRoom("anna1234", "VM-AAAAAA", "1 × Milk", 499, 1);
    if (!a.ok) throw new Error("checkout refused");
    expect((await r.hourShares([a.room.hourId], "anna1234", ROOM_HOUR_MS))[a.room.hourId]).toMatchObject({ orders: 1, final: true, shareCents: 1000 });
  });
});
