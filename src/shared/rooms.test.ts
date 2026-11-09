// Addendum A rules: a room never lasts past its hour, never takes more than 5, closes in its last 10 minutes.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { minutesLeftText, ROOM_HOUR_MS, ROOM_LAST_CALL_MS, ROOM_MAX_PEOPLE, roomEndsAt, roomStatus } from "./rooms";

describe("room status", () => {
  it("open, full and last call follow the clock and the head count", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 * ROOM_HOUR_MS }), fc.integer({ min: 0, max: ROOM_MAX_PEOPLE }), (elapsed, people) => {
        const v = roomStatus("north", ROOM_HOUR_MS, people, elapsed); // an hour that started at 0
        const ended = elapsed >= ROOM_HOUR_MS;
        const lastCall = !ended && ROOM_HOUR_MS - elapsed < ROOM_LAST_CALL_MS;
        const open = ended || (!lastCall && people < ROOM_MAX_PEOPLE);
        expect(v).toMatchObject({ endsAt: ended ? null : ROOM_HOUR_MS, open, people: ended ? 0 : people, reopensAt: open ? null : ROOM_HOUR_MS });
      }),
    );
  });
  it("an empty room is open with no clock", () => {
    expect(roomStatus("east", null, 0, 123)).toMatchObject({ open: true, endsAt: null, name: "Toronto East" });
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
    expect([minutesLeftText(10 * 60_000, 0), minutesLeftText(90_000, 0), minutesLeftText(59_999, 0), minutesLeftText(0, 0)]).toEqual(["10 minutes left", "1 minute left", "less than a minute left", "ended"]);
  });
});
