// Addendum A rules and Phase 3 F1 private room rules: a room never lasts past its hour, never takes more than 5,
// closes in its last 10 minutes; private rooms validate 3-40 character names and ids.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  activePrivateRoomRefusal,
  checkedOutRoomRefusal,
  inviteOnlyRefusal,
  isAnyRoomId,
  isInvitedOnlyRoom,
  isPrivateRoomId,
  minutesLeftText,
  normalizeRoomName,
  ROOM_HOUR_MS,
  ROOM_INVITEES_REFUSAL,
  ROOM_LAST_CALL_MS,
  ROOM_MAX_PEOPLE,
  ROOM_MEETING_FAILED_REFUSAL,
  ROOM_NAME_REFUSAL,
  roomEndsAt,
  roomStatus,
  type PrivateRoomInfo,
} from "./rooms";

describe("room status", () => {
  it("open, full and last call follow the clock and the head count", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 * ROOM_HOUR_MS }),
        fc.integer({ min: 0, max: ROOM_MAX_PEOPLE }),
        (elapsed, people) => {
          const v = roomStatus("north", ROOM_HOUR_MS, people, elapsed); // an hour that started at 0
          const ended = elapsed >= ROOM_HOUR_MS;
          const lastCall = !ended && ROOM_HOUR_MS - elapsed < ROOM_LAST_CALL_MS;
          const open = ended || (!lastCall && people < ROOM_MAX_PEOPLE);
          expect(v).toMatchObject({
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
  it("an empty room is open with no clock", () => {
    expect(roomStatus("east", null, 0, 123)).toMatchObject({
      open: true,
      endsAt: null,
      name: "Toronto East",
      privateRoom: null,
    });
  });
  it("an hour ends on a whole minute, 59 to 60 minutes after it started", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 4_000_000_000_000 }), (start) => {
        const end = roomEndsAt(start);
        expect([end % 60_000, end - start > ROOM_HOUR_MS - 60_000 && end - start <= ROOM_HOUR_MS]).toEqual([
          0,
          true,
        ]);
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
  it("validates private room ids, room names (3 to 40 characters), and invite-only views", () => {
    expect(isPrivateRoomId("p_margaret1_1700000000000")).toBe(true);
    expect(isPrivateRoomId("downtown")).toBe(false);
    expect(isAnyRoomId("downtown")).toBe(true);
    expect(isAnyRoomId("p_margaret1_1700000000000")).toBe(true);
    expect(isAnyRoomId("invalid")).toBe(false);

    expect(normalizeRoomName("  ab  ")).toEqual({ ok: false, message: ROOM_NAME_REFUSAL });
    expect(normalizeRoomName("a".repeat(41))).toEqual({ ok: false, message: ROOM_NAME_REFUSAL });
    expect(normalizeRoomName("  Sunny Group  ")).toEqual({ ok: true, name: "Sunny Group" });

    const info: PrivateRoomInfo = {
      id: "p_margaret1_1000",
      name: "Sunny Group",
      creator: "margaret1",
      area: { code: "M5V", label: "M5V 2T6", lat: 43.64, lng: -79.4 },
    };
    const full = roomStatus(info.id, ROOM_HOUR_MS, 2, 1000, info);
    expect(full.name).toBe("Sunny Group");
    expect(full.privateRoom).toEqual(info);
    expect(isInvitedOnlyRoom(full)).toBe(false);
    expect(isInvitedOnlyRoom({ key: info.id, invitedOnly: true, creator: "margaret1" })).toBe(true);

    expect(activePrivateRoomRefusal("3:05 PM")).toBe("You already have a private room open. It ends at 3:05 PM.");
    expect(inviteOnlyRefusal("margaret1")).toBe("Invite only: ask margaret1 to add your username.");
    expect(checkedOutRoomRefusal("Toronto North", "3:05 PM")).toBe(
      "You checked out in Toronto North. You can join another room after 3:05 PM.",
    );
    expect(ROOM_INVITEES_REFUSAL).toBe("You can invite up to 4 people when you create a room.");
    expect(ROOM_MEETING_FAILED_REFUSAL).toBe("The private room could not be created. Try again in a minute.");
  });
});
