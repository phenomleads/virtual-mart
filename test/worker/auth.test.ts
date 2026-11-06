import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { TEST_SITE_PASSWORD } from "./apply-migrations";

const post = (path: string, body: unknown, ip = "9.9.9.9") =>
  exports.default.fetch(`https://example.com${path}`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify(body) });

describe("login and session (Requirement 1.1-1.3)", () => {
  it("refuses a wrong password and a short username, in plain words", async () => {
    const wrong = await post("/api/login", { username: "margaret1", password: "nope" });
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toMatchObject({ ok: false, message: expect.stringContaining("site password") });
    const short = await post("/api/login", { username: "bob", password: TEST_SITE_PASSWORD });
    expect(short.status).toBe(400);
    expect(await short.json()).toMatchObject({ message: expect.stringContaining("at least 7") });
  });

  it("signs in, sets a 30-day HttpOnly cookie, and the cookie opens the API", async () => {
    const res = await post("/api/login", { username: "Margaret1", password: TEST_SITE_PASSWORD });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, username: "margaret1" });
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/vm_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Max-Age=2592000/);
    const session = await exports.default.fetch("https://example.com/api/session", { headers: { cookie: cookie.split(";")[0] ?? "" } });
    expect(await session.json()).toEqual({ ok: true, username: "margaret1" });
    const catalog = await exports.default.fetch("https://example.com/api/catalog", { headers: { cookie: cookie.split(";")[0] ?? "" } });
    expect(((await catalog.json()) as { products: unknown[] }).products).toHaveLength(10);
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
