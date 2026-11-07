// Registry: one instance ("main"). Usernames (max 15, D66) and failed logins per IP (10 in 15 minutes locks
// the IP for 15 minutes). Requirement 1.2, 1.9. Calls are handled one at a time by the platform, so the
// checks below cannot race. No alarms: old rows are deleted on the next call.
import { DurableObject } from "cloudflare:workers";

export const MAX_USERNAMES = 15; // PRD01 D66 (was 10); the block party stays at 10 people
export const MAX_FAILED_LOGINS = 10;
export const LOCK_WINDOW_MS = 15 * 60 * 1000;
export const MAX_ROOM_PEOPLE = 10;
export const ROOM_RESERVATION_MS = 30_000;
export const MAX_TABS_PER_USERNAME = 2;
export const MAX_TABS_TOTAL = 20;
export const TAB_ROW_TTL_MS = 2 * 60 * 60 * 1000;

export type SignInResult = { ok: true; isNew: boolean } | { ok: false; reason: "locked" | "wrong_password" | "store_full" };

export class Registry extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS users (username TEXT PRIMARY KEY, created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL)`);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS failed_logins (ip TEXT NOT NULL, at INTEGER NOT NULL)`);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS ip_locks (ip TEXT PRIMARY KEY, until INTEGER NOT NULL)`);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS room_reservations (username TEXT PRIMARY KEY, until INTEGER NOT NULL)`);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS tabs (username TEXT PRIMARY KEY, count INTEGER NOT NULL, updated_at INTEGER NOT NULL)`);
  }

  /**
   * Block party admission (Requirement 10.12, 10.13). `live` is the room's live participant count. Calls run
   * one at a time, and a granted join holds a reservation for ROOM_RESERVATION_MS (the time a browser
   * needs to join), so two people asking at once when 9 are inside cannot both get in.
   */
  reserveRoomSlot(username: string, live: number, now: number): { ok: true } | { ok: false; reason: "room_full" } {
    const sql = this.ctx.storage.sql;
    sql.exec(`DELETE FROM room_reservations WHERE until <= ?`, now);
    const others = sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM room_reservations WHERE username <> ?`, username).one().n;
    if (live + others >= MAX_ROOM_PEOPLE) return { ok: false, reason: "room_full" };
    sql.exec(`INSERT OR REPLACE INTO room_reservations (username, until) VALUES (?, ?)`, username, now + ROOM_RESERVATION_MS);
    return { ok: true };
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
    sql.exec(`DELETE FROM room_reservations WHERE username = ?`, username);
    return existed;
  }

  releaseRoomSlot(username: string): void {
    this.ctx.storage.sql.exec(`DELETE FROM room_reservations WHERE username = ?`, username);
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
