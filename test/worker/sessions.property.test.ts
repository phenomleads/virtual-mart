// Property 9 (Requirement 1.5): sessions are isolated. Each username has its own ShopperAgent, and the only
// way to reach one is a session cookie for that username. For any two different usernames A and B:
// a cookie signed for A reads back as A, a cookie for A with the name changed to B is refused, and A's
// cookie never opens B's ShopperAgent.
import { env, exports } from "cloudflare:workers";
import * as fc from "fast-check";
import { generateSignedCookie } from "hono/cookie";
import { describe, it } from "vitest";
import { SESSION_COOKIE } from "../../src/server/session";

const usernameArb = fc.stringMatching(/^[a-z0-9]{7,12}$/);
const FAR_FUTURE = Date.now() + 24 * 60 * 60 * 1000;

async function cookieFor(username: string): Promise<string> {
  const key = await env.SESSION_KEY.get();
  const header = await generateSignedCookie(SESSION_COOKIE, `${username}|${FAR_FUTURE}`, key);
  return header.split(";")[0] ?? "";
}

async function sessionUser(cookie: string): Promise<string | null> {
  const res = await exports.default.fetch("https://example.com/api/session", { headers: { cookie } });
  const body = (await res.json()) as { ok: boolean; username?: string };
  return body.ok ? (body.username ?? null) : null;
}

describe("Property 9: sessions are isolated (Requirement 1.5)", () => {
  it("a cookie belongs to exactly one username and cannot be re-labelled", async () => {
    await fc.assert(
      fc.asyncProperty(usernameArb, usernameArb, async (a, b) => {
        fc.pre(a !== b);
        const cookieA = await cookieFor(a);
        if ((await sessionUser(cookieA)) !== a) return false;
        // Same signature, other name: the HMAC no longer matches.
        const relabelled = cookieA.replace(`${SESSION_COOKIE}=${encodeURIComponent(a)}`, `${SESSION_COOKIE}=${encodeURIComponent(b)}`);
        if (relabelled === cookieA) return false;
        if ((await sessionUser(relabelled)) !== null) return false;
        // A's cookie may not open B's ShopperAgent.
        const res = await exports.default.fetch(`https://example.com/agents/shopper-agent/${b}`, { headers: { cookie: cookieA } });
        await res.text();
        return res.status === 403;
      }),
      { numRuns: 60 },
    );
  });
});
