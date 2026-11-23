// Property 3: Room rules over operation sequences (Requirements 4.5, 5.3, 5.6, 6.1, 6.3, 7.2, 23.3, 23.6).
import { env } from "cloudflare:workers";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  isInvitedOnlyRoom,
  ROOM_KEYS,
  ROOM_MAX_PEOPLE,
  type PrivateRoomId,
  type RoomKey,
} from "../../src/shared/rooms";

const USERS = ["shopper01", "shopper02", "shopper03", "shopper04", "shopper05", "shopper06", "shopper07"] as const;
const AREA = { code: "M5V", label: "M5V 2T6", lat: 43.6384, lng: -79.4043 };
const T0 = 5_000_000;

type StepOp =
  | { kind: "create"; actor: string; invitees: string[]; dt: number }
  | { kind: "allow"; actor: string; targetUser: string; roomPick: number; dt: number }
  | { kind: "enter_fixed"; actor: string; room: RoomKey; dt: number }
  | { kind: "enter_private"; actor: string; roomPick: number; dt: number }
  | { kind: "leave"; actor: string; dt: number }
  | { kind: "checkout"; actor: string; dt: number };

const arbUser = fc.constantFrom(...USERS);
const arbRoomKey = fc.constantFrom(...ROOM_KEYS);
const arbDt = fc.integer({ min: 0, max: 15 * 60_000 });

const arbStep: fc.Arbitrary<StepOp> = fc.oneof(
  fc.record({
    kind: fc.constant("create" as const),
    actor: arbUser,
    invitees: fc.array(arbUser, { maxLength: 4 }),
    dt: arbDt,
  }),
  fc.record({
    kind: fc.constant("allow" as const),
    actor: arbUser,
    targetUser: arbUser,
    roomPick: fc.integer({ min: 0, max: 10 }),
    dt: arbDt,
  }),
  fc.record({
    kind: fc.constant("enter_fixed" as const),
    actor: arbUser,
    room: arbRoomKey,
    dt: arbDt,
  }),
  fc.record({
    kind: fc.constant("enter_private" as const),
    actor: arbUser,
    roomPick: fc.integer({ min: 0, max: 10 }),
    dt: arbDt,
  }),
  fc.record({
    kind: fc.constant("leave" as const),
    actor: arbUser,
    dt: arbDt,
  }),
  fc.record({
    kind: fc.constant("checkout" as const),
    actor: arbUser,
    dt: arbDt,
  }),
);

let seq = 0;

describe("Feature: phase3-addons, Property 3: Room rules over operation sequences", () => {
  it("preserves single-place, capacity<=5, allowlist isolation, no-move-on-allow, checkout lock, and 1 active private room per creator", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(arbStep, { minLength: 4, maxLength: 18 }), async (steps) => {
        const r = env.Registry.getByName(`pbt-rooms-${seq++}`);
        let now = T0;
        const privateRooms: { id: PrivateRoomId; creator: string; endsAt: number; allowed: Set<string> }[] = [];

        for (const step of steps) {
          now += step.dt;
          const actor = step.actor;
          const activePrivate = privateRooms.filter((p) => p.endsAt > now);
          const beforeMine = (await r.roomsOverview(actor, now)).mine;
          let stepInvariantsOk = true;

          if (step.kind === "create") {
            const invitees = step.invitees;
            const hadActiveByActor = activePrivate.some((p) => p.creator === actor);
            const res = await r.createPrivateRoom(actor, `Room ${actor}`, AREA, invitees, `mtg-${actor}`, now);

            if (hadActiveByActor) {
              stepInvariantsOk = !res.ok && res.reason === "already_open";
            } else if (beforeMine?.checkedOut) {
              stepInvariantsOk = !res.ok && res.reason === "checked_out";
            } else if (res.ok) {
              privateRooms.push({
                id: res.room.key as PrivateRoomId,
                creator: actor,
                endsAt: res.room.endsAt,
                allowed: new Set([actor, ...invitees]),
              });
            } else {
              stepInvariantsOk = false;
            }
          } else if (step.kind === "allow") {
            const targetRoom = activePrivate[step.roomPick % Math.max(1, activePrivate.length)];
            if (targetRoom) {
              const targetUser = step.targetUser;
              const targetBefore = (await r.roomsOverview(targetUser, now)).mine;
              const res = await r.allowInPrivateRoom(actor, targetRoom.id, targetUser, now);
              const targetAfter = (await r.roomsOverview(targetUser, now)).mine;
              // (d) allowInPrivateRoom never changes room_members
              const unmoved = JSON.stringify(targetAfter) === JSON.stringify(targetBefore);
              if (targetRoom.creator === actor) {
                stepInvariantsOk = unmoved && res.ok;
                targetRoom.allowed.add(targetUser);
              } else {
                stepInvariantsOk = unmoved && !res.ok && res.reason === "not_creator";
              }
            }
          } else if (step.kind === "enter_fixed") {
            const key = step.room;
            const res = await r.enterRoom(actor, key, now);
            if (beforeMine?.checkedOut && beforeMine.key !== key) {
              // (e) checked-out place blocks entering another room until its hour ends
              stepInvariantsOk = !res.ok && res.reason === "checked_out";
            }
          } else if (step.kind === "enter_private") {
            const targetRoom = activePrivate[step.roomPick % Math.max(1, activePrivate.length)];
            if (targetRoom) {
              const res = await r.enterRoom(actor, targetRoom.id, now);
              if (!targetRoom.allowed.has(actor)) {
                // (c) username off the allowlist is never admitted
                stepInvariantsOk = !res.ok && res.reason === "not_invited";
              } else if (beforeMine?.checkedOut && beforeMine.key !== targetRoom.id) {
                stepInvariantsOk = !res.ok && res.reason === "checked_out";
              }
            }
          } else if (step.kind === "leave") {
            const res = await r.leaveRoom(actor, now);
            if (beforeMine?.checkedOut) stepInvariantsOk = res === false;
          } else if (step.kind === "checkout") {
            await r.checkoutInRoom(actor, `VM-${actor}`, "1 × Milk", 499, now);
          }

          expect(stepInvariantsOk).toBe(true);

          // Check invariants after step
          const nowActivePrivate = privateRooms.filter((p) => p.endsAt > now);
          // (f) each creator has at most one active private room
          const creators = nowActivePrivate.map((p) => p.creator);
          expect(new Set(creators).size).toBe(creators.length);

          // Check actor's overview for (b) capacity<=5 and (g) invite-only shape
          const overview = await r.roomsOverview(actor, now);
          const cardsValid = overview.rooms.every((card) => {
            if (isInvitedOnlyRoom(card)) {
              const keysOk = JSON.stringify(Object.keys(card).toSorted()) === JSON.stringify(["creator", "invitedOnly", "key"]);
              const tracked = nowActivePrivate.find((p) => p.id === card.key);
              return keysOk && tracked?.allowed.has(actor) === false;
            }
            return card.people <= ROOM_MAX_PEOPLE;
          });
          expect(cardsValid).toBe(true);

          // (a) every user holds at most one active place across all rooms:
          // the sum of people across all rooms equals the number of users with mine !== null,
          // and if the actor is in a private room they are on its allowlist.
          let totalPeopleInRooms = 0;
          for (const card of overview.rooms) {
            if (!isInvitedOnlyRoom(card)) {
              totalPeopleInRooms += card.people;
            }
          }
          for (const privRoom of nowActivePrivate) {
            if (!privRoom.allowed.has(actor)) {
              const creatorOverview = await r.roomsOverview(privRoom.creator, now);
              const privCard = creatorOverview.rooms.find((c) => c.key === privRoom.id);
              if (privCard && !isInvitedOnlyRoom(privCard)) {
                totalPeopleInRooms += privCard.people;
              }
            }
          }
          let usersWithMine = 0;
          for (const u of USERS) {
            // oxlint-disable-next-line no-await-in-loop -- sequential DO overview check across test users
            const uOv = await r.roomsOverview(u, now);
            if (uOv.mine) usersWithMine += 1;
          }
          const detail = overview.mine ? await r.roomDetail(actor, now) : null;
          const priv = nowActivePrivate.find((p) => p.id === overview.mine?.key);
          const mineValid =
            totalPeopleInRooms === usersWithMine &&
            (!overview.mine ||
              (detail?.room.key === overview.mine.key &&
                (detail?.members.length ?? 0) <= ROOM_MAX_PEOPLE &&
                (!priv || priv.allowed.has(actor))));
          expect(mineValid).toBe(true);
        }
      }),
      { numRuns: 100 },
    );
  });
});
