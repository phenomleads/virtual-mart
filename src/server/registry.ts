// Registry: one instance ("main"). Usernames (max 15, D66), failed logins per IP (10 in 15 minutes locks
// the IP for 15 minutes), and unified Public + Private neighborhood rooms for Toronto and San Francisco.
// Calls are handled one at a time by the platform, so checks cannot race. No alarms: old rows are deleted on the next call.
import { DurableObject } from "cloudflare:workers";
import { distanceKm } from "../shared/geo";
import { ORDER_RETENTION_MS, memberShare } from "../shared/orders";
import {
  cityForAreaCode,
  isCityId,
  isPrivateRoomId,
  isPublicRoomId,
  PUBLIC_ROOM_OVERLAP_KM,
  ROOM_LAST_CALL_MS,
  ROOM_LOG_KEEP_MS,
  ROOM_LOG_MAX_LINES,
  ROOM_MAX_PEOPLE,
  roomEndsAt,
  roomStatus,
  type AnyRoomId,
  type CityId,
  type MyRoom,
  type PrivateRoomId,
  type PrivateRoomInfo,
  type PublicRoomId,
  type RoomArea,
  type RoomDetail,
  type RoomOverviewItem,
} from "../shared/rooms";
import { normalizeUsername } from "../shared/username";

export const MAX_USERNAMES = 15; // PRD01 D66
export const MAX_FAILED_LOGINS = 10;
export const LOCK_WINDOW_MS = 15 * 60 * 1000;
export const MAX_TABS_PER_USERNAME = 1; // one store tab per username; a new tab replaces the old
export const MAX_TABS_TOTAL = 20;
export const TAB_ROW_TTL_MS = 2 * 60 * 60 * 1000;

export type SignInResult = { ok: true; isNew: boolean } | { ok: false; reason: "locked" | "wrong_password" | "store_full" };

export type EnterRoomAddressCheck = {
  city: CityId;
  hubCode: string;
  hubLat: number;
  hubLng: number;
};

export type EnterRoomResult =
  | { ok: true; room: MyRoom }
  | {
      ok: false;
      reason: "full" | "last_call" | "checked_out" | "not_invited" | "not_found" | "wrong_city" | "outside_hub";
      reopensAt: number | null;
      room: string;
      city?: CityId;
      creator?: string;
    };

export type CanCreatePublicRoomResult =
  | { ok: true }
  | {
      ok: false;
      reason: "nearby_open";
      existingRoomId: PublicRoomId;
      existingName: string;
      existingOpen: boolean;
      endsAt: number;
      city: CityId;
      distanceKm: number;
    }
  | { ok: false; reason: "checked_out"; room: string; endsAt: number; city: CityId };

export type CreatePublicRoomResult = { ok: true; room: MyRoom } | Exclude<CanCreatePublicRoomResult, { ok: true }>;

export type CanCreatePrivateRoomResult =
  | { ok: true }
  | { ok: false; reason: "already_open"; endsAt: number; city: CityId; existingRoomId: PrivateRoomId }
  | { ok: false; reason: "checked_out"; room: string; endsAt: number; city: CityId };

export type CreatePrivateRoomResult = { ok: true; room: MyRoom } | Exclude<CanCreatePrivateRoomResult, { ok: true }>;

export type AllowInPrivateRoomResult =
  | { ok: true; username: string }
  | { ok: false; reason: "not_found" | "not_creator" | "bad_username"; message: string };

export class Registry extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS users (username TEXT PRIMARY KEY, created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL)`);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS failed_logins (ip TEXT NOT NULL, at INTEGER NOT NULL)`);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS ip_locks (ip TEXT PRIMARY KEY, until INTEGER NOT NULL)`);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS tabs (username TEXT PRIMARY KEY, count INTEGER NOT NULL, updated_at INTEGER NOT NULL)`);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS room_hours (id TEXT PRIMARY KEY, room TEXT NOT NULL, started_at INTEGER NOT NULL, ends_at INTEGER NOT NULL)`);
    ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS room_members (hour_id TEXT NOT NULL, username TEXT NOT NULL, joined_at INTEGER NOT NULL, left_at INTEGER, order_id TEXT, order_items TEXT, order_items_cents INTEGER, checked_out_at INTEGER, PRIMARY KEY (hour_id, username))`,
    );
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS room_log (hour_id TEXT NOT NULL, at INTEGER NOT NULL, username TEXT NOT NULL, text TEXT NOT NULL)`);
    ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS public_rooms (id TEXT PRIMARY KEY, creator TEXT NOT NULL, name TEXT NOT NULL, city TEXT NOT NULL, area_code TEXT NOT NULL, area_label TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, started_at INTEGER NOT NULL, ends_at INTEGER NOT NULL)`,
    );
    ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS area_meetings (area_code TEXT PRIMARY KEY, meeting_id TEXT NOT NULL, created_at INTEGER NOT NULL)`,
    );
    ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS private_rooms (id TEXT PRIMARY KEY, creator TEXT NOT NULL, name TEXT NOT NULL, area_code TEXT NOT NULL, area_label TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, started_at INTEGER NOT NULL, ends_at INTEGER NOT NULL)`,
    );
    ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS private_room_allowed (room_id TEXT NOT NULL, username TEXT NOT NULL, added_at INTEGER NOT NULL, PRIMARY KEY (room_id, username))`,
    );
    ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS user_meetings (username TEXT PRIMARY KEY, meeting_id TEXT NOT NULL, created_at INTEGER NOT NULL)`,
    );
  }

  /** Open store tabs per username, reported by each ShopperAgent when a tab connects or closes. */
  reportTabs(username: string, count: number, now: number): void {
    const sql = this.ctx.storage.sql;
    if (count <= 0) sql.exec(`DELETE FROM tabs WHERE username = ?`, username);
    else sql.exec(`INSERT OR REPLACE INTO tabs (username, count, updated_at) VALUES (?, ?, ?)`, username, count, now);
  }

  totalTabs(now: number): number {
    return this.ctx.storage.sql.exec<{ n: number | null }>(`SELECT SUM(count) AS n FROM tabs WHERE updated_at > ?`, now - TAB_ROW_TTL_MS).one().n ?? 0;
  }

  /** Every registered username, oldest first (admin script, D67). */
  listUsers(): { username: string; createdAt: number; lastSeenAt: number }[] {
    return this.ctx.storage.sql
      .exec<{ username: string; created_at: number; last_seen_at: number }>(`SELECT username, created_at, last_seen_at FROM users ORDER BY created_at`)
      .toArray()
      .map((r) => ({ username: r.username, createdAt: r.created_at, lastSeenAt: r.last_seen_at }));
  }

  /** Frees a username (admin script, D67) and cleans up rooms owned by or holding only that deleted user. */
  removeUser(username: string): boolean {
    const sql = this.ctx.storage.sql;
    const now = Date.now();
    const existed = sql.exec(`SELECT 1 FROM users WHERE username = ?`, username).toArray().length > 0;
    sql.exec(`DELETE FROM users WHERE username = ?`, username);
    sql.exec(`DELETE FROM tabs WHERE username = ?`, username);
    sql.exec(`DELETE FROM user_meetings WHERE username = ?`, username);
    sql.exec(`DELETE FROM private_room_allowed WHERE username = ?`, username);
    sql.exec(`UPDATE room_members SET left_at = ? WHERE username = ? AND left_at IS NULL`, now, username);

    // Delete any private rooms created by this deleted account so ghost rooms never remain.
    const ownedPriv = sql.exec<{ id: string }>(`SELECT id FROM private_rooms WHERE creator = ?`, username).toArray();
    for (const r of ownedPriv) {
      sql.exec(`DELETE FROM private_room_allowed WHERE room_id = ?`, r.id);
      sql.exec(`DELETE FROM room_members WHERE hour_id = ?`, r.id);
      sql.exec(`DELETE FROM room_log WHERE hour_id = ?`, r.id);
      sql.exec(`DELETE FROM room_hours WHERE id = ?`, r.id);
      sql.exec(`DELETE FROM private_rooms WHERE id = ?`, r.id);
    }

    // Delete any public rooms created by this deleted account if nobody else is still inside them.
    const ownedPub = sql.exec<{ id: string }>(`SELECT id FROM public_rooms WHERE creator = ?`, username).toArray();
    for (const r of ownedPub) {
      const remaining = sql
        .exec<{ n: number }>(`SELECT COUNT(*) AS n FROM room_members WHERE hour_id = ? AND left_at IS NULL`, r.id)
        .one().n;
      if (remaining === 0) {
        sql.exec(`DELETE FROM room_members WHERE hour_id = ?`, r.id);
        sql.exec(`DELETE FROM room_log WHERE hour_id = ?`, r.id);
        sql.exec(`DELETE FROM room_hours WHERE id = ?`, r.id);
        sql.exec(`DELETE FROM public_rooms WHERE id = ?`, r.id);
      }
    }
    return existed;
  }

  // ---- Reusable RealtimeKit meeting IDs (bounded: 1 per curated area + 1 per private-room creator) ----

  areaMeetingFor(areaCode: string): string | null {
    const row = this.ctx.storage.sql
      .exec<{ meeting_id: string }>(`SELECT meeting_id FROM area_meetings WHERE area_code = ?`, areaCode)
      .toArray()[0];
    return row?.meeting_id ?? null;
  }

  saveAreaMeeting(areaCode: string, meetingId: string, now: number): void {
    this.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO area_meetings (area_code, meeting_id, created_at) VALUES (?, ?, ?)`,
      areaCode,
      meetingId,
      now,
    );
  }

  meetingFor(username: string): string | null {
    const row = this.ctx.storage.sql
      .exec<{ meeting_id: string }>(`SELECT meeting_id FROM user_meetings WHERE username = ?`, username)
      .toArray()[0];
    return row?.meeting_id ?? null;
  }

  saveMeeting(username: string, meetingId: string, now: number): void {
    this.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO user_meetings (username, meeting_id, created_at) VALUES (?, ?, ?)`,
      username,
      meetingId,
      now,
    );
  }

  // ---- Public rooms (max 1 open public room per area or within 10 km; no preloaded empty rooms) ----

  canCreatePublicRoom(username: string, area: RoomArea, now: number): CanCreatePublicRoomResult {
    const mine = this.#mine(username, now);
    if (mine?.checkedOut) {
      return { ok: false, reason: "checked_out", room: mine.name, endsAt: mine.endsAt, city: mine.area.city };
    }
    const active = this.ctx.storage.sql
      .exec<{ id: string; name: string; city: string; area_code: string; lat: number; lng: number; ends_at: number }>(
        `SELECT id, name, city, area_code, lat, lng, ends_at FROM public_rooms WHERE ends_at > ? ORDER BY started_at ASC, id ASC`,
        now,
      )
      .toArray();
    for (const r of active) {
      const dist = r.area_code === area.code ? 0 : distanceKm({ lat: area.lat, lon: area.lng }, { lat: r.lat, lon: r.lng });
      if (dist <= PUBLIC_ROOM_OVERLAP_KM) {
        const people = this.#people(r.id);
        const existingOpen = now < r.ends_at - ROOM_LAST_CALL_MS && people < ROOM_MAX_PEOPLE;
        const city = isCityId(r.city) ? r.city : cityForAreaCode(r.area_code);
        return {
          ok: false,
          reason: "nearby_open",
          existingRoomId: r.id as PublicRoomId,
          existingName: r.name,
          existingOpen,
          endsAt: r.ends_at,
          city,
          distanceKm: Math.round(dist * 10) / 10,
        };
      }
    }
    return { ok: true };
  }

  createPublicRoom(username: string, name: string, area: RoomArea, meetingId: string, now: number): CreatePublicRoomResult {
    this.#forgetOldRooms(now);
    const check = this.canCreatePublicRoom(username, area, now);
    if (!check.ok) return check;

    const mine = this.#mine(username, now);
    if (mine) this.leaveRoom(username, now);
    if (meetingId) this.saveAreaMeeting(area.code, meetingId, now);

    const id: PublicRoomId = `pub_${area.code}_${now}`;
    const endsAt = roomEndsAt(now);
    const sql = this.ctx.storage.sql;
    sql.exec(
      `INSERT INTO public_rooms (id, creator, name, city, area_code, area_label, lat, lng, started_at, ends_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      username,
      name,
      area.city,
      area.code,
      area.label,
      area.lat,
      area.lng,
      now,
      endsAt,
    );
    sql.exec(`INSERT INTO room_hours (id, room, started_at, ends_at) VALUES (?, ?, ?, ?)`, id, id, now, endsAt);
    sql.exec(`INSERT OR REPLACE INTO room_members (hour_id, username, joined_at, left_at) VALUES (?, ?, ?, NULL)`, id, username, now);
    const room = this.#mine(username, now);
    if (!room) throw new Error("public room place was not saved");
    return { ok: true, room };
  }

  // ---- Private rooms (invite-only; no 10 km restriction; max 1 active private room per creator) ----

  canCreatePrivateRoom(username: string, now: number): CanCreatePrivateRoomResult {
    const active = this.ctx.storage.sql
      .exec<{ id: string; area_code: string; ends_at: number }>(
        `SELECT id, area_code, ends_at FROM private_rooms WHERE creator = ? AND ends_at > ? ORDER BY started_at DESC LIMIT 1`,
        username,
        now,
      )
      .toArray()[0];
    if (active) {
      return {
        ok: false,
        reason: "already_open",
        endsAt: active.ends_at,
        city: cityForAreaCode(active.area_code),
        existingRoomId: active.id as PrivateRoomId,
      };
    }
    const mine = this.#mine(username, now);
    if (mine?.checkedOut) {
      return { ok: false, reason: "checked_out", room: mine.name, endsAt: mine.endsAt, city: mine.area.city };
    }
    return { ok: true };
  }

  createPrivateRoom(
    username: string,
    name: string,
    area: RoomArea,
    invitees: string[],
    meetingId: string,
    now: number,
  ): CreatePrivateRoomResult {
    this.#forgetOldRooms(now);
    const check = this.canCreatePrivateRoom(username, now);
    if (!check.ok) return check;

    const mine = this.#mine(username, now);
    if (mine) this.leaveRoom(username, now);
    if (meetingId) this.saveMeeting(username, meetingId, now);

    const id: PrivateRoomId = `p_${username}_${now}`;
    const endsAt = roomEndsAt(now);
    const sql = this.ctx.storage.sql;
    sql.exec(
      `INSERT INTO private_rooms (id, creator, name, area_code, area_label, lat, lng, started_at, ends_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      username,
      name,
      area.code,
      area.label,
      area.lat,
      area.lng,
      now,
      endsAt,
    );
    sql.exec(`INSERT INTO room_hours (id, room, started_at, ends_at) VALUES (?, ?, ?, ?)`, id, id, now, endsAt);
    sql.exec(`INSERT OR IGNORE INTO private_room_allowed (room_id, username, added_at) VALUES (?, ?, ?)`, id, username, now);
    for (const raw of invitees) {
      const clean = normalizeUsername(raw);
      if (clean && clean !== username) {
        sql.exec(`INSERT OR IGNORE INTO private_room_allowed (room_id, username, added_at) VALUES (?, ?, ?)`, id, clean, now);
      }
    }
    sql.exec(`INSERT OR REPLACE INTO room_members (hour_id, username, joined_at, left_at) VALUES (?, ?, ?, NULL)`, id, username, now);
    const room = this.#mine(username, now);
    if (!room) throw new Error("private room place was not saved");
    return { ok: true, room };
  }

  /** Adds a username to an open private room's allowlist without moving anyone. */
  allowInPrivateRoom(creator: string, roomId: string, rawUsername: string, now: number): AllowInPrivateRoomResult {
    if (!isPrivateRoomId(roomId)) {
      return { ok: false, reason: "not_found", message: "That private room does not exist." };
    }
    const p = this.#privateRoom(roomId, now);
    if (!p) {
      return { ok: false, reason: "not_found", message: "That private room has ended." };
    }
    if (p.info.creator !== creator) {
      return { ok: false, reason: "not_creator", message: "Only the room creator can invite people to this private room." };
    }
    const username = normalizeUsername(rawUsername);
    if (!username) {
      return {
        ok: false,
        reason: "bad_username",
        message:
          "Your friend's username needs 7 to 32 English letters or numbers, with no spaces or symbols. For example: margaret1.",
      };
    }
    this.ctx.storage.sql.exec(
      `INSERT OR IGNORE INTO private_room_allowed (room_id, username, added_at) VALUES (?, ?, ?)`,
      roomId,
      username,
      now,
    );
    return { ok: true, username };
  }

  /** All currently open public and private rooms (no preloaded empty rooms), plus the caller's place. */
  roomsOverview(username: string, now: number): { rooms: RoomOverviewItem[]; mine: MyRoom | null } {
    this.#forgetOldRooms(now);
    const openPublic = this.ctx.storage.sql
      .exec<{
        id: string;
        name: string;
        city: string;
        area_code: string;
        area_label: string;
        lat: number;
        lng: number;
        ends_at: number;
      }>(
        `SELECT id, name, city, area_code, area_label, lat, lng, ends_at FROM public_rooms WHERE ends_at > ? ORDER BY started_at ASC, id ASC`,
        now,
      )
      .toArray();
    const publicViews: RoomOverviewItem[] = openPublic.map((r) => {
      const id = r.id as PublicRoomId;
      const area: RoomArea = {
        code: r.area_code,
        label: r.area_label,
        city: isCityId(r.city) ? r.city : cityForAreaCode(r.area_code),
        lat: r.lat,
        lng: r.lng,
      };
      return roomStatus(id, r.name, area, r.ends_at, this.#people(id), now, null);
    });

    const openPrivate = this.ctx.storage.sql
      .exec<{
        id: string;
        creator: string;
        name: string;
        area_code: string;
        area_label: string;
        lat: number;
        lng: number;
        ends_at: number;
      }>(
        `SELECT id, creator, name, area_code, area_label, lat, lng, ends_at FROM private_rooms WHERE ends_at > ? ORDER BY started_at ASC, id ASC`,
        now,
      )
      .toArray();
    const privateViews: RoomOverviewItem[] = openPrivate.flatMap((r) => {
      const id = r.id as PrivateRoomId;
      if (!this.#isAllowedInPrivateRoom(id, username)) {
        return [];
      }
      const area: RoomArea = {
        code: r.area_code,
        label: r.area_label,
        city: cityForAreaCode(r.area_code),
        lat: r.lat,
        lng: r.lng,
      };
      const info: PrivateRoomInfo = { id, name: r.name, creator: r.creator, area };
      return [roomStatus(id, r.name, area, r.ends_at, this.#people(id), now, info)];
    });
    return { rooms: [...publicViews, ...privateViews], mine: this.#mine(username, now) };
  }

  /** Takes a place in an open public or private room. Leaves another room first if allowed. */
  enterRoom(username: string, key: AnyRoomId, now: number, addressCheck?: EnterRoomAddressCheck): EnterRoomResult {
    const sql = this.ctx.storage.sql;
    if (isPrivateRoomId(key)) {
      const p = this.#privateRoom(key, now);
      if (!p) return { ok: false, reason: "not_found", reopensAt: null, room: key };
      if (!this.#isAllowedInPrivateRoom(key, username)) {
        return { ok: false, reason: "not_invited", reopensAt: null, room: p.info.name, creator: p.info.creator };
      }
      if (addressCheck && p.info.area.city !== addressCheck.city) {
        return { ok: false, reason: "wrong_city", reopensAt: null, room: p.info.name, city: p.info.area.city };
      }
      const mine = this.#mine(username, now);
      if (mine?.key === key) return { ok: true, room: mine };
      if (mine?.checkedOut) {
        return { ok: false, reason: "checked_out", reopensAt: mine.endsAt, room: mine.name, city: mine.area.city };
      }
      const status = roomStatus(key, p.info.name, p.info.area, p.endsAt, this.#people(key), now, p.info);
      if (!status.open) {
        return {
          ok: false,
          reason: status.why === "full" ? "full" : "last_call",
          reopensAt: status.reopensAt,
          room: status.name,
          city: p.info.area.city,
        };
      }
      if (mine) this.leaveRoom(username, now);
      sql.exec(`INSERT OR REPLACE INTO room_members (hour_id, username, joined_at, left_at) VALUES (?, ?, ?, NULL)`, key, username, now);
      const room = this.#mine(username, now);
      if (!room) throw new Error("private room place was not saved");
      return { ok: true, room };
    }

    if (isPublicRoomId(key)) {
      const pub = this.#publicRoom(key, now);
      if (!pub) return { ok: false, reason: "not_found", reopensAt: null, room: key };
      if (addressCheck) {
        if (pub.area.city !== addressCheck.city) {
          return { ok: false, reason: "wrong_city", reopensAt: null, room: pub.name, city: pub.area.city };
        }
        const dist =
          pub.area.code === addressCheck.hubCode
            ? 0
            : distanceKm({ lat: addressCheck.hubLat, lon: addressCheck.hubLng }, { lat: pub.area.lat, lon: pub.area.lng });
        if (dist > PUBLIC_ROOM_OVERLAP_KM) {
          return { ok: false, reason: "outside_hub", reopensAt: null, room: pub.name, city: pub.area.city };
        }
      }
      const mine = this.#mine(username, now);
      if (mine?.key === key) return { ok: true, room: mine };
      if (mine?.checkedOut) {
        return { ok: false, reason: "checked_out", reopensAt: mine.endsAt, room: mine.name, city: mine.area.city };
      }
      const status = roomStatus(key, pub.name, pub.area, pub.endsAt, this.#people(key), now, null);
      if (!status.open) {
        return {
          ok: false,
          reason: status.why === "full" ? "full" : "last_call",
          reopensAt: status.reopensAt,
          room: status.name,
          city: pub.area.city,
        };
      }
      if (mine) this.leaveRoom(username, now);
      sql.exec(`INSERT OR REPLACE INTO room_members (hour_id, username, joined_at, left_at) VALUES (?, ?, ?, NULL)`, key, username, now);
      const room = this.#mine(username, now);
      if (!room) throw new Error("public room place was not saved");
      return { ok: true, room };
    }

    return { ok: false, reason: "not_found", reopensAt: null, room: key };
  }

  /** Leaves a room before checking out; the place frees up. Checked-out places stay. */
  leaveRoom(username: string, now: number): boolean {
    const mine = this.#mine(username, now);
    if (!mine || mine.checkedOut) return false;
    this.ctx.storage.sql.exec(`UPDATE room_members SET left_at = ? WHERE hour_id = ? AND username = ?`, now, mine.hourId, username);
    return true;
  }

  /** What everyone in the caller's room sees: members, their orders, the shared fee now, the voice log. */
  roomDetail(username: string, now: number): RoomDetail | null {
    const room = this.#mine(username, now);
    if (!room) return null;
    const rows = this.ctx.storage.sql
      .exec<{ username: string; order_items: string | null; order_items_cents: number | null; checked_out_at: number | null }>(
        `SELECT username, order_items, order_items_cents, checked_out_at FROM room_members WHERE hour_id = ? AND left_at IS NULL ORDER BY joined_at, username`,
        room.hourId,
      )
      .toArray();
    const members = rows.map((r) => ({ username: r.username, checkedOut: r.checked_out_at !== null, items: r.order_items, itemsCents: r.order_items_cents }));
    const checkedOut = members.filter((m) => m.checkedOut).length;
    const log = this.ctx.storage.sql
      .exec<{ at: number; username: string; text: string }>(`SELECT at, username, text FROM room_log WHERE hour_id = ? ORDER BY at, rowid`, room.hourId)
      .toArray()
      .map((r) => ({ at: r.at, who: r.username, text: r.text }));
    const shareNowCents = memberShare(room.checkedOut ? this.#checkoutIndex(room.hourId, username) : checkedOut, room.checkedOut ? checkedOut : checkedOut + 1);
    return { room, members, checkedOut, shareNowCents, log };
  }

  /** Records a placed order in the shopper's room hour. The order waits until the hour ends. */
  checkoutInRoom(username: string, orderId: string, items: string, itemsCents: number, now: number): { ok: true; room: MyRoom; shareNowCents: number; orders: number } | { ok: false; reason: "no_room" | "checked_out" } {
    const mine = this.#mine(username, now);
    if (!mine) return { ok: false, reason: "no_room" };
    if (mine.checkedOut) return { ok: false, reason: "checked_out" };
    this.ctx.storage.sql.exec(
      `UPDATE room_members SET order_id = ?, order_items = ?, order_items_cents = ?, checked_out_at = ? WHERE hour_id = ? AND username = ?`,
      orderId,
      items.slice(0, 500),
      itemsCents,
      now,
      mine.hourId,
      username,
    );
    const orders = this.#checkedOutCount(mine.hourId);
    return { ok: true, room: { ...mine, checkedOut: true }, shareNowCents: memberShare(this.#checkoutIndex(mine.hourId, username), orders), orders };
  }

  /** For "Your orders": the shopper's share in each room hour, and whether it is final (the hour ended). */
  hourShares(hourIds: string[], username: string, now: number): Record<string, { orders: number; final: boolean; shareCents: number; endsAt: number }> {
    const out: Record<string, { orders: number; final: boolean; shareCents: number; endsAt: number }> = {};
    for (const id of hourIds) {
      const h = this.ctx.storage.sql.exec<{ ends_at: number }>(`SELECT ends_at FROM room_hours WHERE id = ?`, id).toArray()[0];
      if (!h) continue;
      const orders = this.#checkedOutCount(id);
      out[id] = { orders, final: now >= h.ends_at, shareCents: memberShare(this.#checkoutIndex(id, username), orders), endsAt: h.ends_at };
    }
    return out;
  }

  /** A finished line said by this shopper at their room's block party. */
  appendRoomLine(username: string, text: string, now: number): boolean {
    const mine = this.#mine(username, now);
    const clean = text.replace(/\s+/g, " ").trim().slice(0, 300);
    if (!mine || !clean) return false;
    const sql = this.ctx.storage.sql;
    const n = sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM room_log WHERE hour_id = ?`, mine.hourId).one().n;
    if (n >= ROOM_LOG_MAX_LINES) return false;
    sql.exec(`INSERT INTO room_log (hour_id, at, username, text) VALUES (?, ?, ?, ?)`, mine.hourId, now, username, clean);
    return true;
  }

  #publicRoom(id: PublicRoomId, now: number): { name: string; area: RoomArea; endsAt: number } | null {
    const r = this.ctx.storage.sql
      .exec<{
        name: string;
        city: string;
        area_code: string;
        area_label: string;
        lat: number;
        lng: number;
        ends_at: number;
      }>(
        `SELECT name, city, area_code, area_label, lat, lng, ends_at FROM public_rooms WHERE id = ? AND ends_at > ? LIMIT 1`,
        id,
        now,
      )
      .toArray()[0];
    if (!r) return null;
    return {
      name: r.name,
      area: {
        code: r.area_code,
        label: r.area_label,
        city: isCityId(r.city) ? r.city : cityForAreaCode(r.area_code),
        lat: r.lat,
        lng: r.lng,
      },
      endsAt: r.ends_at,
    };
  }

  #privateRoom(id: PrivateRoomId, now: number): { info: PrivateRoomInfo; endsAt: number } | null {
    const r = this.ctx.storage.sql
      .exec<{
        id: string;
        creator: string;
        name: string;
        area_code: string;
        area_label: string;
        lat: number;
        lng: number;
        ends_at: number;
      }>(
        `SELECT id, creator, name, area_code, area_label, lat, lng, ends_at FROM private_rooms WHERE id = ? AND ends_at > ? LIMIT 1`,
        id,
        now,
      )
      .toArray()[0];
    if (!r) return null;
    return {
      info: {
        id: r.id as PrivateRoomId,
        name: r.name,
        creator: r.creator,
        area: {
          code: r.area_code,
          label: r.area_label,
          city: cityForAreaCode(r.area_code),
          lat: r.lat,
          lng: r.lng,
        },
      },
      endsAt: r.ends_at,
    };
  }

  #isAllowedInPrivateRoom(roomId: PrivateRoomId, username: string): boolean {
    return (
      this.ctx.storage.sql
        .exec(`SELECT 1 FROM private_room_allowed WHERE room_id = ? AND username = ? LIMIT 1`, roomId, username)
        .toArray().length > 0
    );
  }

  #people(hourId: string): number {
    return this.ctx.storage.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM room_members WHERE hour_id = ? AND left_at IS NULL`, hourId).one().n;
  }

  #mine(username: string, now: number): MyRoom | null {
    const r = this.ctx.storage.sql
      .exec<{ id: string; room: string; ends_at: number; checked_out_at: number | null }>(
        `SELECT h.id, h.room, h.ends_at, m.checked_out_at FROM room_members m JOIN room_hours h ON h.id = m.hour_id WHERE m.username = ? AND m.left_at IS NULL AND h.ends_at > ? ORDER BY h.started_at DESC LIMIT 1`,
        username,
        now,
      )
      .toArray()[0];
    if (!r) return null;
    if (isPublicRoomId(r.room)) {
      const pub = this.#publicRoom(r.room, now);
      if (!pub) return null;
      return {
        key: r.room,
        kind: "public",
        name: pub.name,
        area: pub.area,
        hourId: r.id,
        endsAt: r.ends_at,
        checkedOut: r.checked_out_at !== null,
        privateRoom: null,
      };
    }
    if (isPrivateRoomId(r.room)) {
      const p = this.#privateRoom(r.room, now);
      if (!p) return null;
      return {
        key: r.room,
        kind: "private",
        name: p.info.name,
        area: p.info.area,
        hourId: r.id,
        endsAt: r.ends_at,
        checkedOut: r.checked_out_at !== null,
        privateRoom: p.info,
      };
    }
    return null;
  }

  #checkedOutCount(hourId: string): number {
    return this.ctx.storage.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM room_members WHERE hour_id = ? AND checked_out_at IS NOT NULL`, hourId).one().n;
  }

  #checkoutIndex(hourId: string, username: string): number {
    const names = this.ctx.storage.sql
      .exec<{ username: string }>(`SELECT username FROM room_members WHERE hour_id = ? AND checked_out_at IS NOT NULL ORDER BY checked_out_at, username`, hourId)
      .toArray()
      .map((r) => r.username);
    return Math.max(0, names.indexOf(username));
  }

  #forgetOldRooms(now: number): void {
    const sql = this.ctx.storage.sql;
    sql.exec(`DELETE FROM room_log WHERE hour_id IN (SELECT id FROM room_hours WHERE ends_at < ?)`, now - ROOM_LOG_KEEP_MS);
    const old = now - ORDER_RETENTION_MS;
    sql.exec(`DELETE FROM room_members WHERE hour_id IN (SELECT id FROM room_hours WHERE ends_at < ?)`, old);
    sql.exec(`DELETE FROM room_hours WHERE ends_at < ?`, old);
    sql.exec(`DELETE FROM public_rooms WHERE ends_at < ?`, old);
    sql.exec(`DELETE FROM private_room_allowed WHERE room_id IN (SELECT id FROM private_rooms WHERE ends_at < ?)`, old);
    sql.exec(`DELETE FROM private_rooms WHERE ends_at < ?`, old);
  }

  signIn(username: string, ip: string, passwordOk: boolean, now: number): SignInResult {
    const sql = this.ctx.storage.sql;
    sql.exec(`DELETE FROM failed_logins WHERE at <= ?`, now - LOCK_WINDOW_MS);
    sql.exec(`DELETE FROM ip_locks WHERE until <= ?`, now);
    if (sql.exec(`SELECT 1 FROM ip_locks WHERE ip = ?`, ip).toArray().length > 0) return { ok: false, reason: "locked" };

    if (!passwordOk) {
      sql.exec(`INSERT INTO failed_logins (ip, at) VALUES (?, ?)`, ip, now);
      const failures = sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM failed_logins WHERE ip = ?`, ip).one().n;
      if (failures >= MAX_FAILED_LOGINS) {
        sql.exec(`INSERT OR REPLACE INTO ip_locks (ip, until) VALUES (?, ?)`, ip, now + LOCK_WINDOW_MS);
        sql.exec(`DELETE FROM failed_logins WHERE ip = ?`, ip);
        return { ok: false, reason: "locked" };
      }
      return { ok: false, reason: "wrong_password" };
    }

    const exists = sql.exec(`SELECT 1 FROM users WHERE username = ?`, username).toArray().length > 0;
    if (!exists) {
      const count = sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM users`).one().n;
      if (count >= MAX_USERNAMES) return { ok: false, reason: "store_full" };
      sql.exec(`INSERT INTO users (username, created_at, last_seen_at) VALUES (?, ?, ?)`, username, now, now);
    } else {
      sql.exec(`UPDATE users SET last_seen_at = ? WHERE username = ?`, username, now);
    }
    return { ok: true, isNew: !exists };
  }
}
