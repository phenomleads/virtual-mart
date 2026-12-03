import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { TEST_SITE_PASSWORD } from "./apply-migrations";

const post = (path: string, body: unknown, ip = "9.9.9.9") =>
  exports.default.fetch(`https://example.com${path}`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify(body) });

describe("login and session (Requirement 1.1-1.3, Phase 3 Requirement 20.3-20.4)", () => {
  it("refuses a wrong password and a short username, in plain words", async () => {
    const wrong = await post("/api/login", { username: "margaret1", password: "nope" });
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toMatchObject({ ok: false, message: expect.stringContaining("site password") });
    const short = await post("/api/login", { username: "bob", password: TEST_SITE_PASSWORD });
    expect(short.status).toBe(400);
    expect(await short.json()).toMatchObject({ message: expect.stringContaining("at least 7") });
  });

  it("signs in, returns isNew on first login only, sets cookies, and logout clears both", async () => {
    const res = await post("/api/login", { username: "Margaret1", password: TEST_SITE_PASSWORD });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, username: "margaret1", isNew: true });
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("set-cookie") ?? ""];
    const sessionHeader = setCookies.find((c) => c.startsWith("vm_session=")) ?? "";
    const flagHeader = setCookies.find((c) => c.startsWith("vm_signed_in=")) ?? "";

    expect(sessionHeader).toMatch(/vm_session=/);
    expect(sessionHeader).toMatch(/HttpOnly/i);
    expect(sessionHeader).toMatch(/Max-Age=2592000/);

    expect(flagHeader).toMatch(/^vm_signed_in=1;/);
    expect(flagHeader).toMatch(/SameSite=Lax/i);
    expect(flagHeader).not.toMatch(/HttpOnly/i);

    const cookiePair = sessionHeader.split(";")[0] ?? "";
    const session = await exports.default.fetch("https://example.com/api/session", { headers: { cookie: cookiePair } });
    expect(await session.json()).toEqual({ ok: true, username: "margaret1" });

    const logout = await exports.default.fetch("https://example.com/api/logout", {
      method: "POST",
      headers: { cookie: cookiePair },
    });
    expect(logout.status).toBe(200);
    await logout.text();
    const logoutCookies = logout.headers.getSetCookie ? logout.headers.getSetCookie() : [logout.headers.get("set-cookie") ?? ""];
    expect(logoutCookies.some((c) => c.startsWith("vm_signed_in=;"))).toBe(true);

    // Returning user login reports isNew: false.
    const second = await post("/api/login", { username: "margaret1", password: TEST_SITE_PASSWORD });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ ok: true, username: "margaret1", isNew: false });
  });

  it.each(["/api/session", "/api/catalog"])("%s without a session answers 401", async (path) => {
    const res = await exports.default.fetch(`https://example.com${path}`);
    expect(res.status).toBe(401);
    await res.text();
  });

  it("refuses a tampered cookie", async () => {
    const res = await exports.default.fetch("https://example.com/api/session", { headers: { cookie: "vm_session=margaret1%7C99999999999999.forged" } });
    expect(res.status).toBe(401);
    await res.text();
  });
});
