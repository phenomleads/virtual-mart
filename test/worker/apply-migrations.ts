// Setup file: runs before each test file. Applies D1 migrations (idempotent) and seeds the Secrets Store
// values the login code reads (adminSecretsStore, test-apis.mdx "Secrets Store").
import { adminSecretsStore, applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

export const TEST_SITE_PASSWORD = "test-site-password";
export const TEST_ADMIN_TOKEN = "test-admin-token-at-least-32-chars-long";

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

async function seed(name: "SITE_PASSWORD" | "SESSION_KEY" | "RTK_API_TOKEN" | "ADMIN_TOKEN", value: string): Promise<void> {
  using admin = adminSecretsStore(env[name]);
  const existing = await admin.list();
  if (!existing.some((s) => s.name === `VM_${name}`)) await admin.create(value);
}
await seed("SITE_PASSWORD", TEST_SITE_PASSWORD);
await seed("SESSION_KEY", "test-session-key-not-secret");
await seed("RTK_API_TOKEN", "test-rtk-api-token");
await seed("ADMIN_TOKEN", TEST_ADMIN_TOKEN);
