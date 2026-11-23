// Unified neighborhood rooms (Public and Private) for Toronto and San Francisco.
// Pure rules shared by the server, screens, and property tests. A room's hour starts when it is created;
// nothing runs on a timer: every status here is worked out from the clock when read.
// Note: coordinates stay server-only in area-table.ts; only city/code/name metadata lives here.

export type CityId = "toronto" | "san-francisco";

export type CityInfo = {
  id: CityId;
  name: string;
  region: string;
  timeZone: string;
  tzShort: string;
};

export const TORONTO_CITY: CityInfo = { id: "toronto", name: "Toronto", region: "Ontario", timeZone: "America/Toronto", tzShort: "ET" };
export const SAN_FRANCISCO_CITY: CityInfo = { id: "san-francisco", name: "San Francisco", region: "California", timeZone: "America/Los_Angeles", tzShort: "PT" };

export const CITIES: readonly CityInfo[] = [TORONTO_CITY, SAN_FRANCISCO_CITY] as const;

export type CuratedArea = {
  code: string;
  city: CityId;
  neighborhood: string;
  /** Default display name for a public room, e.g. "Downtown Toronto (M5V)". */
  name: string;
};

export const CURATED_AREAS: readonly CuratedArea[] = [
  // Toronto (Ontario)
  { code: "M5V", city: "toronto", neighborhood: "Downtown Toronto", name: "Downtown Toronto (M5V)" },
  { code: "M4E", city: "toronto", neighborhood: "The Beaches", name: "The Beaches (M4E)" },
  { code: "M2N", city: "toronto", neighborhood: "North York", name: "North York (M2N)" },
  { code: "M1P", city: "toronto", neighborhood: "Scarborough", name: "Scarborough (M1P)" },
  { code: "M9A", city: "toronto", neighborhood: "Etobicoke", name: "Etobicoke (M9A)" },
  { code: "M9V", city: "toronto", neighborhood: "Rexdale", name: "Rexdale (M9V)" },
  // San Francisco (California)
  { code: "94103", city: "san-francisco", neighborhood: "SoMa", name: "SoMa (94103)" },
  { code: "94110", city: "san-francisco", neighborhood: "Mission District", name: "Mission District (94110)" },
  { code: "94122", city: "san-francisco", neighborhood: "Sunset District", name: "Sunset District (94122)" },
  { code: "94123", city: "san-francisco", neighborhood: "Marina", name: "Marina (94123)" },
  { code: "94132", city: "san-francisco", neighborhood: "Lake Merced", name: "Lake Merced (94132)" },
] as const;

export function isCityId(raw: string): raw is CityId {
  return raw === "toronto" || raw === "san-francisco";
}

export function cityInfo(city: CityId): CityInfo {
  return city === "san-francisco" ? SAN_FRANCISCO_CITY : TORONTO_CITY;
}

export function areasForCity(city: CityId): readonly CuratedArea[] {
  return CURATED_AREAS.filter((a) => a.city === city);
}

export function curatedArea(rawCode: string): CuratedArea | undefined {
  const clean = rawCode.trim().toUpperCase();
  return CURATED_AREAS.find((a) => a.code === clean);
}

export function cityForAreaCode(code: string): CityId {
  const found = curatedArea(code);
  if (found) return found.city;
  return /^\d/.test(code.trim()) ? "san-francisco" : "toronto";
}

export type PublicRoomId = `pub_${string}`;
export type PrivateRoomId = `p_${string}`;
export type AnyRoomId = PublicRoomId | PrivateRoomId;

export const ROOM_HOUR_MS = 60 * 60 * 1000; // a room's hour (D90)
export const ROOM_MAX_PEOPLE = 5; // places per room (user, 2026-11-08)
export const ROOM_MAX_INVITEES = 4; // 4 invitees + creator = 5 places
export const ROOM_LAST_CALL_MS = 10 * 60 * 1000; // no new people in the last 10 minutes
export const ROOM_LOG_MAX_LINES = 500;
export const ROOM_LOG_KEEP_MS = 24 * 60 * 60 * 1000; // transcripts are deleted after 1 day (Requirement 15.7)
export const PUBLIC_ROOM_OVERLAP_KM = 10; // no duplicate public room in the same area or within 10 km

export const ROOM_NAME_MIN = 3;
export const ROOM_NAME_MAX = 40;

export const ROOM_NAME_REFUSAL = "Room names are 3 to 40 characters.";
export const CURATED_AREA_REFUSAL = "Choose a Toronto postal code or San Francisco ZIP code from the list.";
export const ROOM_INVITEES_REFUSAL = "You can invite up to 4 people when you create a room.";
export const ROOM_MEETING_FAILED_REFUSAL = "The room could not be created. Try again in a minute.";

export function activePrivateRoomRefusal(atText: string): string {
  return `You already have a private room open. It ends at ${atText}.`;
}
export function inviteOnlyRefusal(creator: string): string {
  return `Invite only: ask ${creator} to add your username.`;
}
export function checkedOutRoomRefusal(room: string, atText: string): string {
  return `You checked out in ${room}. You can join another room after ${atText}.`;
}
export function publicRoomNearbyRefusal(
  existingName: string,
  open: boolean,
  endsAtText: string,
  distanceKm: number,
): string {
  const where = distanceKm <= 0 ? "" : ` nearby (${distanceKm.toFixed(1)} km away, within ${PUBLIC_ROOM_OVERLAP_KM} km)`;
  if (open) {
    return `${existingName} is already open${where}. Enter that room instead.`;
  }
  return `${existingName} is already open${where} and is full or closed to new people. Wait until ${endsAtText} to start a new public room.`;
}

export function normalizeRoomName(raw: string): { ok: true; name: string } | { ok: false; message: string } {
  const name = raw.trim();
  if (name.length < ROOM_NAME_MIN || name.length > ROOM_NAME_MAX) {
    return { ok: false, message: ROOM_NAME_REFUSAL };
  }
  return { ok: true, name };
}

export function isPublicRoomId(key: string): key is PublicRoomId {
  return /^pub_[A-Z0-9]{3,5}_\d+$/.test(key);
}
export function isPrivateRoomId(key: string): key is PrivateRoomId {
  return /^p_[a-z0-9]{7,32}_\d+$/.test(key);
}
export function isAnyRoomId(key: string): key is AnyRoomId {
  return isPublicRoomId(key) || isPrivateRoomId(key);
}

export type RoomArea = { code: string; label: string; city: CityId; lat: number; lng: number };
/** Backwards-compatible alias for RadiusMap and tests. */
export type PrivateRoomArea = RoomArea;
export type PrivateRoomInfo = { id: PrivateRoomId; name: string; creator: string; area: RoomArea };

/** What a Non_Invitee receives for an open Private_Room (Requirement 5.8). */
export type InvitedOnlyRoomView = { key: PrivateRoomId; invitedOnly: true; creator: string };

/** What anyone allowed to enter sees about a room, for the room picker. */
export type RoomView = {
  key: AnyRoomId;
  kind: "public" | "private";
  name: string;
  area: RoomArea;
  endsAt: number | null;
  people: number;
  open: boolean;
  reopensAt: number | null;
  why: "open" | "full" | "last_call" | null;
  privateRoom: PrivateRoomInfo | null;
  invitedOnly?: false;
};

export type RoomOverviewItem = RoomView | InvitedOnlyRoomView;

export function isInvitedOnlyRoom(r: RoomOverviewItem): r is InvitedOnlyRoomView {
  return "invitedOnly" in r && r.invitedOnly === true;
}

/**
 * When an hour that starts at `startedAt` ends: one hour later, rounded down to the whole minute, so every
 * time shown or spoken is exact. An hour is 59 to 60 minutes, never longer.
 */
export function roomEndsAt(startedAt: number): number {
  return Math.floor((startedAt + ROOM_HOUR_MS) / 60_000) * 60_000;
}

/** Status of an active public or private room based on the clock and current head count. */
export function roomStatus(
  key: AnyRoomId,
  name: string,
  area: RoomArea,
  endsAt: number | null,
  people: number,
  now: number,
  privateRoom: PrivateRoomInfo | null = null,
): RoomView {
  const kind = privateRoom ? "private" : "public";
  if (endsAt === null || now >= endsAt) {
    return { key, kind, name, area, endsAt: null, people: 0, open: true, reopensAt: null, why: "open", privateRoom };
  }
  if (endsAt - now < ROOM_LAST_CALL_MS) {
    return { key, kind, name, area, endsAt, people, open: false, reopensAt: endsAt, why: "last_call", privateRoom };
  }
  if (people >= ROOM_MAX_PEOPLE) {
    return { key, kind, name, area, endsAt, people, open: false, reopensAt: endsAt, why: "full", privateRoom };
  }
  return { key, kind, name, area, endsAt, people, open: true, reopensAt: null, why: "open", privateRoom };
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
export type MyRoom = {
  key: AnyRoomId;
  kind: "public" | "private";
  name: string;
  area: RoomArea;
  hourId: string;
  endsAt: number;
  checkedOut: boolean;
  privateRoom: PrivateRoomInfo | null;
};

/** A member as everyone in the room sees them. */
export type RoomMember = { username: string; checkedOut: boolean; items: string | null; itemsCents: number | null };
export type RoomLine = { at: number; who: string; text: string };
export type RoomDetail = {
  room: MyRoom;
  members: RoomMember[];
  checkedOut: number;
  shareNowCents: number;
  log: RoomLine[];
};
