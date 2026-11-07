import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("worker", () => {
  it("answers the health check", async () => {
    const response = await exports.default.fetch("http://example.com/api/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("does not receive tooling credentials from .env.local", () => {
    // wrangler.jsonc "secrets.required" is the allow-list; nothing else may reach Worker code.
    const keys = Object.keys(env);
    expect(keys).not.toContain("CLOUDFLARE_API_TOKEN");
    expect(keys).not.toContain("CLOUDFLARE_ACCOUNT_ID");
    // Only the Secrets Store bindings (read with .get()) may look like secrets; no plain-text values.
    expect(keys.filter((k) => /TOKEN|SECRET|KEY|PASSWORD/i.test(k)).toSorted()).toEqual(["ADMIN_TOKEN", "RTK_API_TOKEN", "SESSION_KEY", "SITE_PASSWORD"]);
    for (const s of [env.SITE_PASSWORD, env.SESSION_KEY, env.RTK_API_TOKEN]) expect(typeof s.get).toBe("function");
  });
});
