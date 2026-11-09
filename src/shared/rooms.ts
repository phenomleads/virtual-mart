// Neighborhood rooms (PRD01 D90, phase 2 requirements Addendum A). Pure rules shared by the server, the
// screens and the property tests. A room's hour starts when the first person enters; nothing runs on a
// timer: every status here is worked out from the clock when it is read.
export const ROOMS = [
  { key: "downtown", name: "Toronto Downtown" },
  { key: "north", name: "Toronto North" },
  { key: "west", name: "Toronto West" },
  { key: "east", name: "Toronto East" },
] as const;
export type RoomKey = (typeof ROOMS)[number]["key"];
export const ROOM_KEYS = ROOMS.map((r) => r.key) as readonly RoomKey[];

export const ROOM_HOUR_MS = 60 * 60 * 1000; // a room's hour (D90)
export const ROOM_MAX_PEOPLE = 5; // places per room (user, 2026-11-08; Addendum A item 3 said 10)
export const ROOM_LAST_CALL_MS = 10 * 60 * 1000; // no new people in the last 10 minutes
export const ROOM_LOG_MAX_LINES = 500;
export const ROOM_LOG_KEEP_MS = 24 * 60 * 60 * 1000; // transcripts are deleted after 1 day (Requirement 15.7)

export function roomName(key: string): string {
  return ROOMS.find((r) => r.key === key)?.name ?? key;
}
export function isRoomKey(key: string): key is RoomKey {
  return (ROOM_KEYS as readonly string[]).includes(key);
}

/** What anyone may see about a room, for the room picker. */
export type RoomView = { key: RoomKey; name: string; endsAt: number | null; people: number; open: boolean; reopensAt: number | null; why: "open" | "full" | "last_call" | null };

/**
 * When an hour that starts at `startedAt` ends: one hour later, rounded down to the whole minute, so every
 * time shown or spoken ("opens again at 6:06 AM") is exact. An hour is 59 to 60 minutes, never longer.
 */
export function roomEndsAt(startedAt: number): number {
  return Math.floor((startedAt + ROOM_HOUR_MS) / 60_000) * 60_000;
}

/** A room whose current hour ends at `endsAt` (or null: no hour, nobody in it). */
export function roomStatus(key: RoomKey, endsAt: number | null, people: number, now: number): RoomView {
  const name = roomName(key);
  if (endsAt === null || now >= endsAt) return { key, name, endsAt: null, people: 0, open: true, reopensAt: null, why: "open" };
  if (endsAt - now < ROOM_LAST_CALL_MS) return { key, name, endsAt, people, open: false, reopensAt: endsAt, why: "last_call" };
  if (people >= ROOM_MAX_PEOPLE) return { key, name, endsAt, people, open: false, reopensAt: endsAt, why: "full" };
  return { key, name, endsAt, people, open: true, reopensAt: null, why: "open" };
}

/** "42 minutes left", "1 minute left", "less than a minute left", "ended". Whole minutes, rounded down. */
export function minutesLeftText(endsAt: number, now: number): string {
  const ms = endsAt - now;
  if (ms <= 0) return "ended";
  const minutes = Math.floor(ms / 60_000);
  if (minutes === 0) return "less than a minute left";
  return `${minutes} minute${minutes === 1 ? "" : "s"} left`;
}

/** The shopper's own place in a room during its hour. */
export type MyRoom = { key: RoomKey; name: string; hourId: string; endsAt: number; checkedOut: boolean };

/** A member as everyone in the room sees them (Addendum A item 8, items shown for the demo). */
export type RoomMember = { username: string; checkedOut: boolean; items: string | null; itemsCents: number | null };
export type RoomLine = { at: number; who: string; text: string };
export type RoomDetail = { room: MyRoom; members: RoomMember[]; checkedOut: number; shareNowCents: number; log: RoomLine[] };
