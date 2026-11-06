// Registry: one instance ("main"). Usernames (max 10) and failed logins per IP (10 in 15 minutes locks
// the IP for 15 minutes). Requirement 1.2, 1.9. Calls are handled one at a time by the platform, so the
// checks below cannot race. No alarms: old rows are deleted on the next call.
import { DurableObject } from "cloudflare:workers";

export const MAX_USERNAMES = 10;
export const MAX_FAILED_LOGINS = 10;
export const LOCK_WINDOW_MS = 15 * 60 * 1000;

export type SignInResult = { ok: true; isNew: boolean } | { ok: false; reason: "locked" | "wrong_password" | "store_full" };

export class Registry extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS users (username TEXT PRIMARY KEY, created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL)`);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS failed_logins (ip TEXT NOT NULL, at INTEGER NOT NULL)`);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS ip_locks (ip TEXT PRIMARY KEY, until INTEGER NOT NULL)`);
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
