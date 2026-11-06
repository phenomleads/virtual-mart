#!/usr/bin/env node
// Copies one value from the environment into a Secrets Store secret without printing it.
// Usage: node scripts/secret-from-env.mjs <ENV_NAME> <SECRET_NAME> [--remote]   (SECRETS_STORE_ID from env)
// Example: node scripts/secret-from-env.mjs CLOUDFLARE_API_TOKEN VM_RTK_API_TOKEN --remote  (PRD01 D41)
import { spawnSync } from "node:child_process";

const [envName, secretName] = process.argv.slice(2);
const remote = process.argv.includes("--remote") ? ["--remote"] : [];
const storeId = process.env.SECRETS_STORE_ID;
const value = envName ? process.env[envName] : undefined;
if (!storeId || !secretName || !value) {
  console.error("Need SECRETS_STORE_ID, an env name holding a value, and a secret name.");
  process.exit(2);
}
const run = (args) => spawnSync("pnpm", ["exec", "wrangler", "secrets-store", "secret", ...args], { encoding: "utf8" });
const listed = run(["list", storeId, "--per-page", "100", ...remote]).stdout ?? "";
const id = [...listed.matchAll(/│\s*([A-Z0-9_]+)\s*│\s*([0-9a-f]{32})\s*│/g)].find((m) => m[1] === secretName)?.[2];
const args = id ? ["update", storeId, "--secret-id", id, "--value", value, ...remote] : ["create", storeId, "--name", secretName, "--scopes", "workers", "--value", value, ...remote];
const r = run(args);
if (r.status !== 0) {
  console.error(`Could not ${id ? "update" : "create"} ${secretName} (exit ${r.status}).`);
  process.exit(1);
}
process.stdout.write(`${secretName}: ${id ? "updated" : "created"}${remote.length ? " (remote)" : " (local)"}\n`);
