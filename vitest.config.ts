import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Two projects:
// - unit: pure logic with no runtime APIs (cart, speech rewriter, key state machine, timers). Runs in Node.
//   Property-based tests (fast-check) live here.
// - worker: server code inside the Workers runtime with real bindings, via @cloudflare/vitest-plugin
//   (ext-docs/.../workers/testing/vitest-integration). That plugin does not support custom environments,
//   hence the separate project.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          include: ["src/shared/**/*.test.ts", "src/client/**/*.test.ts", "src/server/assistant/**/*.test.ts"],
        },
      },
      {
        // remoteBindings: false keeps tests offline and free: the AI binding is not proxied to the real
        // service (option `remoteBindings` in @cloudflare/vitest-plugin 1.6.0). D1 migrations are applied
        // by test/worker/apply-migrations.ts (configuration.mdx, readD1Migrations).
        plugins: [
          cloudflareTest(async () => ({
            wrangler: { configPath: "./wrangler.jsonc" },
            remoteBindings: false,
            miniflare: {
              bindings: { TEST_MIGRATIONS: await readD1Migrations(path.join(import.meta.dirname, "migrations")) },
              // Same binding names as vite.config.ts, in a test-only store; values seeded in the setup file.
              secretsStoreSecrets: {
                SITE_PASSWORD: { store_id: "test-store", secret_name: "VM_SITE_PASSWORD" },
                SESSION_KEY: { store_id: "test-store", secret_name: "VM_SESSION_KEY" },
                RTK_API_TOKEN: { store_id: "test-store", secret_name: "VM_RTK_API_TOKEN" },
                ADMIN_TOKEN: { store_id: "test-store", secret_name: "VM_ADMIN_TOKEN" },
              },
            },
          })),
        ],
        test: {
          name: "worker",
          include: ["test/worker/**/*.test.ts"],
          setupFiles: ["./test/worker/apply-migrations.ts"],
          // The first request in a file transforms the Worker and the agents SDK inside workerd (measured
          // 4-5 s cold on 2026-11-06, above Vitest's 5 s default). Later tests take milliseconds.
          testTimeout: 20_000,
        },
      },
    ],
  },
});
