// Registry: one instance ("main"). Usernames (max 15, D66) and failed logins per IP (10 in 15 minutes locks
// the IP for 15 minutes). Requirement 1.2, 1.9. Calls are handled one at a time by the platform, so the
// checks below cannot race. No alarms: old rows are deleted on the next call.
import { DurableObject } from "cloudflare:workers";
import { ORDER_RETENTION_MS, memberShare } from "../shared/orders";
import { isRoomKey, ROOM_KEYS, ROOM_LOG_KEEP_MS, ROOM_LOG_MAX_LINES, roomEndsAt, roomName, roomStatus, type MyRoom, type RoomDetail, type RoomKey, type RoomView } from "../shared/rooms";

export const MAX_USERNAMES = 15; // PRD01 D66 (was 10)
export const MAX_FAILED_LOGINS = 10;
export const LOCK_WINDOW_MS = 15 * 60 * 1000;
export const MAX_TABS_PER_USERNAME = 1; // one store tab per username (Addendum A item 16); a new tab replaces the old
export const MAX_TABS_TOTAL = 20;
export const TAB_ROW_TTL_MS = 2 * 60 * 60 * 1000;

export type SignInResult = { ok: true; isNew: boolean } | { ok: false; reason: "locked" | "wrong_password" | "store_full" };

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
  }

  /**
   * Open store tabs per username (Requirement 1.6), reported by each ShopperAgent when a tab connects or
   * closes. Rows older than TAB_ROW_TTL_MS are ignored, so a crashed tab cannot block the store forever
   * (connections end after 1 hour anyway).
   */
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

  /** Frees a username (admin script, D67). The shopper's own data is deleted by ShopperAgent.forgetShopper(). */
  removeUser(username: string): boolean {
    const sql = this.ctx.storage.sql;
    const existed = sql.exec(`SELECT 1 FROM users WHERE username = ?`, username).toArray().length > 0;
    sql.exec(`DELETE FROM users WHERE username = ?`, username);
    sql.exec(`DELETE FROM tabs WHERE username = ?`, username);
    sql.exec(`UPDATE room_members SET left_at = ? WHERE username = ? AND left_at IS NULL AND checked_out_at IS NULL`, Date.now(), username);
    return existed;
  }

  // ---- Neighborhood rooms (PRD01 D90, requirements Addendum A) ------------------------------------
  // An hour row is created when the first person enters a room; the room is "in its hour" while now <
  // ends_at. Members hold their place until the hour ends (left_at stays null), unless they leave before
  // checking out. Nothing runs on a timer: every answer is worked out from the clock here (Requirement 12.2).
  // Old tables "groups" and "room_reservations" from earlier versions are no longer used (left in place).

  /** The room picker: each room's clock, head count and whether it takes new people; plus the caller's place. */
  roomsOverview(username: string, now: number): { rooms: RoomView[]; mine: MyRoom | null } {
    this.#forgetOldRooms(now);
    const rooms = ROOM_KEYS.map((key) => {
      const h = this.#currentHour(key, now);
      return roomStatus(key, h ? h.ends_at : null, h ? this.#people(h.id) : 0, now);
    });
    return { rooms, mine: this.#mine(username, now) };
  }

  /** Takes a place in a room (starting its hour if it is empty). Leaves another room first if allowed. */
  enterRoom(username: string, key: RoomKey, now: number): { ok: true; room: MyRoom } | { ok: false; reason: "full" | "last_call" | "checked_out"; reopensAt: number | null; room: string } {
    const mine = this.#mine(username, now);
    if (mine?.key === key) return { ok: true, room: mine };
    if (mine?.checkedOut) return { ok: false, reason: "checked_out", reopensAt: mine.endsAt, room: mine.name };
    const h = this.#currentHour(key, now);
    const status = roomStatus(key, h ? h.ends_at : null, h ? this.#people(h.id) : 0, now);
    if (!status.open) return { ok: false, reason: status.why === "full" ? "full" : "last_call", reopensAt: status.reopensAt, room: status.name };
    if (mine) this.leaveRoom(username, now);
    const sql = this.ctx.storage.sql;
    let hourId = h?.id;
    if (!hourId) {
      hourId = `${key}-${now}`;
      sql.exec(`INSERT INTO room_hours (id, room, started_at, ends_at) VALUES (?, ?, ?, ?)`, hourId, key, now, roomEndsAt(now));
    }
    sql.exec(`INSERT OR REPLACE INTO room_members (hour_id, username, joined_at, left_at) VALUES (?, ?, ?, NULL)`, hourId, username, now);
    const room = this.#mine(username, now);
    if (!room) throw new Error("room place was not saved");
    return { ok: true, room };
  }

  /** Leaves a room before checking out; the place frees up (Addendum A item 13). Checked-out places stay. */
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
    // A shopper who has not checked out sees the share they would pay if they checked out now.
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

  /** A finished line said by this shopper at their room's block party (shared log, user 2026-11-08). */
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

  #currentHour(key: RoomKey, now: number): { id: string; ends_at: number } | undefined {
    return this.ctx.storage.sql.exec<{ id: string; ends_at: number }>(`SELECT id, ends_at FROM room_hours WHERE room = ? AND ends_at > ? ORDER BY started_at DESC LIMIT 1`, key, now).toArray()[0];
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
    if (!r || !isRoomKey(r.room)) return null;
    return { key: r.room, name: roomName(r.room), hourId: r.id, endsAt: r.ends_at, checkedOut: r.checked_out_at !== null };
  }

  #checkedOutCount(hourId: string): number {
    return this.ctx.storage.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM room_members WHERE hour_id = ? AND checked_out_at IS NOT NULL`, hourId).one().n;
  }

  /** 0-based order of the shopper's checkout in the hour; the first take the leftover cents of the split. */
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
      sql.exec(`UPDATE users SET last_seen_at = ? WHERE username = ?`, now, username);
    }
    return { ok: true, isNew: !exists };
  }
}
