// Unified Public & Private room rules (Toronto & San Francisco): 1-hour rooms, max 5 people,
// 10-minute last call, curated areas, 3-40 character custom private names, and 10 km public overlap messages.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  activePrivateRoomRefusal,
  areasForCity,
  checkedOutRoomRefusal,
  CURATED_AREA_REFUSAL,
  CURATED_AREAS,
  curatedArea,
  inviteOnlyRefusal,
  isAnyRoomId,
  isInvitedOnlyRoom,
  isPrivateRoomId,
  isPublicRoomId,
  minutesLeftText,
  normalizeRoomName,
  publicRoomNearbyRefusal,
  ROOM_HOUR_MS,
  ROOM_INVITEES_REFUSAL,
  ROOM_LAST_CALL_MS,
  ROOM_MAX_PEOPLE,
  ROOM_MEETING_FAILED_REFUSAL,
  ROOM_NAME_REFUSAL,
  roomEndsAt,
  roomStatus,
  type PrivateRoomInfo,
  type RoomArea,
} from "./rooms";

const M5V_AREA: RoomArea = { code: "M5V", label: "Downtown Toronto (M5V)", city: "toronto", lat: 43.6384, lng: -79.4043 };

describe("room status and curated areas", () => {
  it("exposes curated Toronto (6) and San Francisco (5) areas", () => {
    expect(areasForCity("toronto")).toHaveLength(6);
    expect(areasForCity("san-francisco")).toHaveLength(5);
    expect(CURATED_AREAS).toHaveLength(11);
    expect(curatedArea("m5v")).toMatchObject({ code: "M5V", city: "toronto", name: "Downtown Toronto (M5V)" });
    expect(curatedArea("94103")).toMatchObject({ code: "94103", city: "san-francisco", name: "SoMa (94103)" });
    expect(curatedArea("H2X")).toBeUndefined();
    expect(CURATED_AREA_REFUSAL).toMatch(/Toronto postal code or San Francisco ZIP code/);
  });

  it("open, full and last call follow the clock and the head count", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 * ROOM_HOUR_MS }),
        fc.integer({ min: 0, max: ROOM_MAX_PEOPLE }),
        (elapsed, people) => {
          const v = roomStatus("pub_M5V_1000", "Downtown Toronto (M5V)", M5V_AREA, ROOM_HOUR_MS, people, elapsed);
          const ended = elapsed >= ROOM_HOUR_MS;
          const lastCall = !ended && ROOM_HOUR_MS - elapsed < ROOM_LAST_CALL_MS;
          const open = ended || (!lastCall && people < ROOM_MAX_PEOPLE);
          expect(v).toMatchObject({
            kind: "public",
            endsAt: ended ? null : ROOM_HOUR_MS,
            open,
            people: ended ? 0 : people,
            reopensAt: open ? null : ROOM_HOUR_MS,
            privateRoom: null,
          });
        },
      ),
    );
  });

  it("an hour ends on a whole minute, 59 to 60 minutes after it started", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 4_000_000_000_000 }), (start) => {
        const end = roomEndsAt(start);
        expect([end % 60_000, end - start > ROOM_HOUR_MS - 60_000 && end - start <= ROOM_HOUR_MS]).toEqual([0, true]);
      }),
    );
  });

  it("says the time left in whole minutes", () => {
    expect([
      minutesLeftText(10 * 60_000, 0),
      minutesLeftText(90_000, 0),
      minutesLeftText(59_999, 0),
      minutesLeftText(0, 0),
    ]).toEqual(["10 minutes left", "1 minute left", "less than a minute left", "ended"]);
  });

  it("validates public and private room ids, room names (3 to 40 chars), nearby refusals, and invite-only views", () => {
    expect(isPublicRoomId("pub_M5V_1700000000000")).toBe(true);
    expect(isPublicRoomId("pub_94103_1700000000000")).toBe(true);
    expect(isPublicRoomId("downtown")).toBe(false);
    expect(isPrivateRoomId("p_margaret1_1700000000000")).toBe(true);
    expect(isPrivateRoomId("pub_M5V_1700000000000")).toBe(false);
    expect(isAnyRoomId("pub_M5V_1700000000000")).toBe(true);
    expect(isAnyRoomId("p_margaret1_1700000000000")).toBe(true);
    expect(isAnyRoomId("downtown")).toBe(false);

    expect(normalizeRoomName("  ab  ")).toEqual({ ok: false, message: ROOM_NAME_REFUSAL });
    expect(normalizeRoomName("a".repeat(41))).toEqual({ ok: false, message: ROOM_NAME_REFUSAL });
    expect(normalizeRoomName("  Sunny Group  ")).toEqual({ ok: true, name: "Sunny Group" });

    const info: PrivateRoomInfo = {
      id: "p_margaret1_1000",
      name: "Sunny Group",
      creator: "margaret1",
      area: M5V_AREA,
    };
    const full = roomStatus(info.id, info.name, info.area, ROOM_HOUR_MS, 2, 1000, info);
    expect(full.kind).toBe("private");
    expect(full.name).toBe("Sunny Group");
    expect(full.privateRoom).toEqual(info);
    expect(isInvitedOnlyRoom(full)).toBe(false);
    expect(isInvitedOnlyRoom({ key: info.id, invitedOnly: true, creator: "margaret1" })).toBe(true);

    expect(publicRoomNearbyRefusal("SoMa (94103)", true, "4:15 PM PT", 0)).toBe("SoMa (94103) is already open. Enter that room instead.");
    expect(publicRoomNearbyRefusal("SoMa (94103)", true, "4:15 PM PT", 6.5)).toBe(
      "SoMa (94103) is already open nearby (6.5 km away, within 10 km). Enter that room instead.",
    );
    expect(publicRoomNearbyRefusal("SoMa (94103)", false, "4:15 PM PT", 6.5)).toBe(
      "SoMa (94103) is already open nearby (6.5 km away, within 10 km) and is full or closed to new people. Wait until 4:15 PM PT to start a new public room.",
    );
    expect(activePrivateRoomRefusal("3:05 PM ET")).toBe("You already have a private room open. It ends at 3:05 PM ET.");
    expect(inviteOnlyRefusal("margaret1")).toBe("Invite only: ask margaret1 to add your username.");
    expect(checkedOutRoomRefusal("Downtown Toronto (M5V)", "3:05 PM ET")).toBe(
      "You checked out in Downtown Toronto (M5V). You can join another room after 3:05 PM ET.",
    );
    expect(ROOM_INVITEES_REFUSAL).toBe("You can invite up to 4 people when you create a room.");
    expect(ROOM_MEETING_FAILED_REFUSAL).toBe("The room could not be created. Try again in a minute.");
  });
});
