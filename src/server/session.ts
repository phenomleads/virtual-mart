// Signed 30-day session cookie (Requirement 1.1, 1.3; Q31) plus the non-secret vm_signed_in=1 flag cookie
// (Phase 3 F12, Requirement 20.3) so a signed-out browser does not make a 401 /api/session request.
import type { AppContext } from "./app-env";
import { deleteCookie, getSignedCookie, setCookie, setSignedCookie } from "hono/cookie";
import { normalizeUsername } from "../shared/username";

export const SESSION_COOKIE = "vm_session";
export const SIGNED_IN_COOKIE = "vm_signed_in";
export const SESSION_DAYS = 30;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

export async function startSession(c: AppContext, username: string, now = Date.now()): Promise<void> {
  const key = await c.env.SESSION_KEY.get();
  const secure = new URL(c.req.url).protocol === "https:";
  const maxAge = SESSION_MS / 1000;
  await setSignedCookie(c, SESSION_COOKIE, `${username}|${now + SESSION_MS}`, key, {
    httpOnly: true,
    secure,
    sameSite: "Lax",
    path: "/",
    maxAge,
  });
  setCookie(c, SIGNED_IN_COOKIE, "1", {
    httpOnly: false,
    secure,
    sameSite: "Lax",
    path: "/",
    maxAge,
  });
}

export function endSession(c: AppContext): void {
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  deleteCookie(c, SIGNED_IN_COOKIE, { path: "/" });
}

/** The signed-in username, or null when there is no valid, unexpired session. */
export async function readSession(c: AppContext, now = Date.now()): Promise<string | null> {
  const key = await c.env.SESSION_KEY.get();
  const value = await getSignedCookie(c, key, SESSION_COOKIE);
  if (!value) return null;
  const [user, exp] = value.split("|");
  const username = normalizeUsername(user ?? "");
  const expires = Number(exp);
  return username && Number.isSafeInteger(expires) && expires > now ? username : null;
}
