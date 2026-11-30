// Property test: unified Public & Private room invariants over arbitrary operation sequences.
import { env } from "cloudflare:workers";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { distanceKm } from "../../src/shared/geo";
import {
  isInvitedOnlyRoom,
  PUBLIC_ROOM_OVERLAP_KM,
  ROOM_MAX_PEOPLE,
  type PrivateRoomId,
  type PublicRoomId,
  type RoomArea,
} from "../../src/shared/rooms";

const USERS = ["shopper01", "shopper02", "shopper03", "shopper04", "shopper05", "shopper06", "shopper07"] as const;
const AREAS: readonly RoomArea[] = [
  { code: "M5V", label: "Downtown Toronto (M5V)", city: "toronto", lat: 43.6384, lng: -79.4043 },
  { code: "M4E", label: "The Beaches (M4E)", city: "toronto", lat: 43.6777, lng: -79.2945 }, // 9.9 km from M5V
  { code: "M2N", label: "North York (M2N)", city: "toronto", lat: 43.7674, lng: -79.411 },
  { code: "94103", label: "SoMa (94103)", city: "san-francisco", lat: 37.773, lng: -122.4113 },
  { code: "94122", label: "Sunset District (94122)", city: "san-francisco", lat: 37.7605, lng: -122.4839 }, // 6.5 km from 94103
];
const T0 = 5_000_000;

type StepOp =
  | { kind: "create_public"; actor: string; areaIdx: number; dt: number }
  | { kind: "create_private"; actor: string; areaIdx: number; invitees: string[]; dt: number }
  | { kind: "allow"; actor: string; targetUser: string; roomPick: number; dt: number }
  | { kind: "enter_public"; actor: string; roomPick: number; dt: number }
  | { kind: "enter_private"; actor: string; roomPick: number; dt: number }
  | { kind: "leave"; actor: string; dt: number }
  | { kind: "checkout"; actor: string; dt: number };

const arbUser = fc.constantFrom(...USERS);
const arbAreaIdx = fc.integer({ min: 0, max: AREAS.length - 1 });
const arbDt = fc.integer({ min: 1, max: 15 * 60_000 });

const arbStep: fc.Arbitrary<StepOp> = fc.oneof(
  fc.record({ kind: fc.constant("create_public" as const), actor: arbUser, areaIdx: arbAreaIdx, dt: arbDt }),
  fc.record({
    kind: fc.constant("create_private" as const),
    actor: arbUser,
    areaIdx: arbAreaIdx,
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
    kind: fc.constant("enter_public" as const),
    actor: arbUser,
    roomPick: fc.integer({ min: 0, max: 10 }),
    dt: arbDt,
  }),
  fc.record({
    kind: fc.constant("enter_private" as const),
    actor: arbUser,
    roomPick: fc.integer({ min: 0, max: 10 }),
    dt: arbDt,
  }),
  fc.record({ kind: fc.constant("leave" as const), actor: arbUser, dt: arbDt }),
  fc.record({ kind: fc.constant("checkout" as const), actor: arbUser, dt: arbDt }),
);

let seq = 0;

describe("Unified public & private room rules over operation sequences", () => {
  it("preserves 10 km public separation, single-place, capacity<=5, allowlist isolation, no-move-on-allow, checkout lock, and 1 active private room per creator", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(arbStep, { minLength: 4, maxLength: 18 }), async (steps) => {
        const r = env.Registry.getByName(`pbt-rooms-${seq++}`);
        let now = T0;
        const publicRooms: { id: PublicRoomId; area: RoomArea; endsAt: number }[] = [];
        const privateRooms: { id: PrivateRoomId; creator: string; endsAt: number; allowed: Set<string> }[] = [];

        for (const step of steps) {
          now += step.dt;
          const actor = step.actor;
          const activePublic = publicRooms.filter((p) => p.endsAt > now);
          const activePrivate = privateRooms.filter((p) => p.endsAt > now);
          const beforeMine = (await r.roomsOverview(actor, now)).mine;
          let stepInvariantsOk = true;

          if (step.kind === "create_public") {
            const area = AREAS[step.areaIdx] ?? AREAS[0];
            if (!area) continue;
            const nearbyExists = activePublic.some(
              (p) =>
                p.area.code === area.code ||
                distanceKm({ lat: p.area.lat, lon: p.area.lng }, { lat: area.lat, lon: area.lng }) <= PUBLIC_ROOM_OVERLAP_KM,
            );
            const res = await r.createPublicRoom(actor, area.label, area, `mtg-${area.code}`, now);
            if (beforeMine?.checkedOut) {
              stepInvariantsOk = !res.ok && res.reason === "checked_out";
            } else if (nearbyExists) {
              stepInvariantsOk = !res.ok && res.reason === "nearby_open";
            } else if (res.ok) {
              publicRooms.push({ id: res.room.key as PublicRoomId, area, endsAt: res.room.endsAt });
            } else {
              stepInvariantsOk = false;
            }
          } else if (step.kind === "create_private") {
            const area = AREAS[step.areaIdx] ?? AREAS[0];
            if (!area) continue;
            const invitees = step.invitees;
            const hadActiveByActor = activePrivate.some((p) => p.creator === actor);
            const res = await r.createPrivateRoom(actor, `Room ${actor}`, area, invitees, `mtg-${actor}`, now);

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
              const unmoved = JSON.stringify(targetAfter) === JSON.stringify(targetBefore);
              if (targetRoom.creator === actor) {
                stepInvariantsOk = unmoved && res.ok;
                targetRoom.allowed.add(targetUser);
              } else {
                stepInvariantsOk = unmoved && !res.ok && res.reason === "not_creator";
              }
            }
          } else if (step.kind === "enter_public") {
            const targetRoom = activePublic[step.roomPick % Math.max(1, activePublic.length)];
            if (targetRoom) {
              const res = await r.enterRoom(actor, targetRoom.id, now);
              if (beforeMine?.checkedOut && beforeMine.key !== targetRoom.id) {
                stepInvariantsOk = !res.ok && res.reason === "checked_out";
              }
            }
          } else if (step.kind === "enter_private") {
            const targetRoom = activePrivate[step.roomPick % Math.max(1, activePrivate.length)];
            if (targetRoom) {
              const res = await r.enterRoom(actor, targetRoom.id, now);
              if (!targetRoom.allowed.has(actor)) {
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

          // Invariant: no two active public rooms within 10 km of each other
          const nowActivePublic = publicRooms.filter((p) => p.endsAt > now);
          let publicSeparated = true;
          for (let i = 0; i < nowActivePublic.length; i++) {
            for (let j = i + 1; j < nowActivePublic.length; j++) {
              const a = nowActivePublic[i]?.area;
              const b = nowActivePublic[j]?.area;
              if (a && b && (a.code === b.code || distanceKm({ lat: a.lat, lon: a.lng }, { lat: b.lat, lon: b.lng }) <= PUBLIC_ROOM_OVERLAP_KM)) {
                publicSeparated = false;
              }
            }
          }
          expect(publicSeparated).toBe(true);

          // Invariant: each creator has at most 1 active private room
          const nowActivePrivate = privateRooms.filter((p) => p.endsAt > now);
          const creators = nowActivePrivate.map((p) => p.creator);
          expect(new Set(creators).size).toBe(creators.length);

          // Check actor's overview: capacity <= 5 and uninvited private rooms are completely omitted
          const overview = await r.roomsOverview(actor, now);
          const cardsValid = overview.rooms.every((card) => {
            if (isInvitedOnlyRoom(card)) return false;
            if (card.privateRoom) {
              const tracked = nowActivePrivate.find((p) => p.id === card.key);
              return tracked?.allowed.has(actor) === true && card.people <= ROOM_MAX_PEOPLE;
            }
            return card.people <= ROOM_MAX_PEOPLE;
          });
          expect(cardsValid).toBe(true);
          const omittedUninvitedOk = nowActivePrivate
            .filter((p) => !p.allowed.has(actor))
            .every((p) => !overview.rooms.some((c) => c.key === p.id));
          expect(omittedUninvitedOk).toBe(true);

          // Invariant: single place across all rooms
          let totalPeopleInRooms = 0;
          for (const card of overview.rooms) {
            if (!isInvitedOnlyRoom(card)) totalPeopleInRooms += card.people;
          }
          for (const privRoom of nowActivePrivate) {
            if (!privRoom.allowed.has(actor)) {
              const creatorOverview = await r.roomsOverview(privRoom.creator, now);
              const privCard = creatorOverview.rooms.find((c) => c.key === privRoom.id);
              if (privCard && !isInvitedOnlyRoom(privCard)) totalPeopleInRooms += privCard.people;
            }
          }
          let usersWithMine = 0;
          for (const u of USERS) {
            // oxlint-disable-next-line no-await-in-loop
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
      { numRuns: 60 },
    );
  });
});
