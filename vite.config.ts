import { cloudflare } from "@cloudflare/vite-plugin";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // The Secrets Store id is kept out of the repo (user, 2026-11-06): it comes from .env.local and the
  // bindings are added here with the plugin's programmatic config (vite-plugin/reference/api.mdx).
  const storeId = loadEnv(mode, process.cwd(), "").SECRETS_STORE_ID;
  if (!storeId) throw new Error("SECRETS_STORE_ID is missing. Add it to .env.local (see .env.example).");
  // The account store is shared with other projects, so our secret names carry a VM_ prefix.
  const secret = (binding: string) => ({ binding, store_id: storeId, secret_name: `VM_${binding}` });

  return {
    plugins: [
      // Must run before the React plugin (TanStack Router docs): generates src/client/routeTree.gen.ts.
      tanstackRouter({ target: "react", autoCodeSplitting: true, routesDirectory: "src/client/routes", generatedRouteTree: "src/client/routeTree.gen.ts" }),
      react(),
      cloudflare({ config: { secrets_store_secrets: [secret("SITE_PASSWORD"), secret("SESSION_KEY"), secret("RTK_API_TOKEN"), secret("ADMIN_TOKEN")] } }),
    ],
    worker: { format: "es" },
    // Pre-bundle the Worker's dependencies at startup. Without this, Vite discovers them one at a time on the
    // first request and reloads the Worker after each, which crashed `vite dev` (2026-11-06: zod, then
    // hono/cookie, then agents/voice). "virtual_mart" is the Worker environment (name with - as _).
    environments: {
      virtual_mart: { optimizeDeps: { include: ["agents", "agents/voice", "agents/models/ai-sdk", "ai", "zod", "hono", "hono/cookie"] } },
    },
  };
});
