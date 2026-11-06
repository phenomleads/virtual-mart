#!/usr/bin/env node
// Sets the two Virtual Mart secrets (VM_ prefix: the account store is shared with other projects) in the
// local store used by `pnpm dev`, or with --remote in the account store used by the deployed Worker.
// SESSION_KEY gets a new random value that is never printed. SITE_PASSWORD is typed by you at wrangler's
// hidden prompt. Creates each secret, or updates it when it already exists, so it is safe to run again.
// Usage: pnpm run secrets:local   (SECRETS_STORE_ID from the environment or .env.local)
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split("\n")
    .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].replace(/^["']|["']$/g, "")]),
);
const storeId = process.env.SECRETS_STORE_ID ?? env.SECRETS_STORE_ID;
if (!storeId) {
  console.error("SECRETS_STORE_ID is missing: set it in .env.local or in the command environment.");
  process.exit(2);
}

function wrangler(args, stdio) {
  return spawnSync("pnpm", ["exec", "wrangler", "secrets-store", "secret", ...args], { stdio, encoding: "utf8" });
}

// Existing local secrets: rows of the list table look like "│ NAME │ 32-hex id │ ...".
const remote = process.argv.includes("--remote") ? ["--remote"] : [];
const listed = wrangler(["list", storeId, "--per-page", "100", ...remote], ["ignore", "pipe", "inherit"]).stdout ?? "";
const existing = new Map([...listed.matchAll(/│\s*([A-Z0-9_]+)\s*│\s*([0-9a-f]{32})\s*│/g)].map((m) => [m[1], m[2]]));

function set(name, value) {
  const valueArgs = value === undefined ? [] : ["--value", value];
  const id = existing.get(name);
  const args = [...(id ? ["update", storeId, "--secret-id", id, ...valueArgs] : ["create", storeId, "--name", name, "--scopes", "workers", ...valueArgs]), ...remote];
  const r = wrangler(args, ["inherit", "ignore", "inherit"]);
  if (r.status !== 0) {
    console.error(`Could not ${id ? "update" : "create"} ${name} (exit ${r.status}).`);
    process.exit(1);
  }
  process.stdout.write(`${name}: ${id ? "updated" : "created"}\n`);
}

set("VM_SESSION_KEY", randomBytes(32).toString("base64url"));
process.stdout.write("Type the site password testers will use, then press Enter (it is hidden):\n");
set("VM_SITE_PASSWORD", process.env.SITE_PASSWORD_VALUE); // SITE_PASSWORD_VALUE only for automated tests
process.stdout.write("Local secrets ready. Start the app with: pnpm dev\n");
