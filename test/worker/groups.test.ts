// Phase 2 design Property 6 (group expiry) and Requirement 9, inside the Workers runtime.
import { env } from "cloudflare:workers";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { GROUP_MAX_MEMBERS, GROUP_OPEN_MS } from "../../src/shared/orders";

let instance = 0;
const registry = () => env.Registry.getByName(`groups-test-${instance++}`);

describe("group deliveries (Requirement 9)", () => {
  it("splits $10.00 by join order and shares it again when someone leaves", async () => {
    const r = registry();
    const g = await r.openGroup("anna1234", 0);
    expect(await r.joinGroup(g.id, "bobby123", 1)).toMatchObject({ ok: true, members: 2, index: 1 });
    expect(await r.joinGroup(g.id, "carla123", 2)).toMatchObject({ ok: true, members: 3, index: 2 });
    expect(await r.groupShares([g.id], "anna1234", 3)).toEqual({ [g.id]: { members: 3, open: true, shareCents: 334 } });
    expect(await r.leaveGroup(g.id, "carla123", 4)).toBe(true);
    expect((await r.groupShares([g.id], "bobby123", 5))[g.id]?.shareCents).toBe(500);
  });

  it("Property 6: no open group is older than 30 minutes or has more than 10 members", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.record({ op: fc.constantFrom("open", "join", "leave"), who: fc.integer({ min: 0, max: 14 }), dt: fc.integer({ min: 0, max: 6 * 60_000 }) }), { minLength: 1, maxLength: 40 }),
        async (events) => {
          const r = registry();
          const ids: string[] = [];
          let now = 1_000_000;
          for (const e of events) {
            now += e.dt;
            const who = `shopper${e.who}x`;
            const target = ids.at(-1);
            if (e.op === "open" || !target) ids.push((await r.openGroup(who, now)).id);
            else if (e.op === "join") await r.joinGroup(target, who, now);
            else await r.leaveGroup(target, who, now);
            for (const g of await r.openGroups(now)) {
              expect(g.closesAt - now).toBeLessThanOrEqual(GROUP_OPEN_MS);
              expect(g.members).toBeLessThan(GROUP_MAX_MEMBERS);
            }
            const shares = await r.groupShares(ids, who, now);
            for (const s of Object.values(shares)) expect(s.members).toBeLessThanOrEqual(GROUP_MAX_MEMBERS);
          }
        },
      ),
      { numRuns: 25 },
    );
  });

  it("each new neighbor keeps the group open 30 more minutes (user, 2026-11-08)", async () => {
    const r = registry();
    const g = await r.openGroup("anna1234", 0);
    expect(await r.joinGroup(g.id, "bobby123", GROUP_OPEN_MS - 1)).toMatchObject({ ok: true, closesAt: 2 * GROUP_OPEN_MS - 1 });
    expect(await r.joinGroup(g.id, "carla123", GROUP_OPEN_MS + 60_000)).toMatchObject({ ok: true, members: 3 });
  });

  it("refuses closed and full groups", async () => {
    const r = registry();
    const g = await r.openGroup("anna1234", 0);
    expect(await r.joinGroup(g.id, "late1234", GROUP_OPEN_MS)).toEqual({ ok: false, reason: "closed" });
    for (let i = 1; i < GROUP_MAX_MEMBERS; i++) await r.joinGroup(g.id, `member${i}x`, i);
    expect(await r.joinGroup(g.id, "eleventh1", 20)).toEqual({ ok: false, reason: "full" });
  });
});
