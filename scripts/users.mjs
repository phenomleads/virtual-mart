#!/usr/bin/env node
// List or delete Virtual Mart usernames (PRD01 D67). Deleting a name removes it from the store's list
// (freeing a place) and deletes that shopper's cart, allergies and conversation. It cannot be undone.
//
// One-time setup (creates the admin token, stores it in .env.local and in Secrets Store):
//   SECRETS_STORE_ID=<store id> node scripts/users.mjs setup     (then deploy once)
// Then:
//   node scripts/users.mjs list
//   node scripts/users.mjs delete <name> [<name> ...]     asks you to type "delete" to confirm
// Times are shown in Toronto time. Set BASE to use another deployment.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

const BASE = process.env.BASE ?? "https://virtual-mart.phenomleads.com";
const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split("\n")
    .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].replace(/^["']|["']$/g, "")]),
);
const [command, ...names] = process.argv.slice(2);
const time = (ms) => new Date(ms).toLocaleString("sv-SE", { timeZone: "America/Toronto" });
const dollars = (cents) => `$${(cents / 100).toFixed(2)}`;

if (command === "setup") {
  if (env.VM_ADMIN_TOKEN) {
    console.info("VM_ADMIN_TOKEN is already in .env.local. Copying it to Secrets Store again.");
  } else {
    env.VM_ADMIN_TOKEN = randomBytes(32).toString("base64url");
    appendFileSync(".env.local", `\n# Admin token for scripts/users.mjs (D67). Never share or commit.\nVM_ADMIN_TOKEN=${env.VM_ADMIN_TOKEN}\n`);
    console.info("Created VM_ADMIN_TOKEN in .env.local (value not shown).");
  }
  const r = spawnSync("node", ["scripts/secret-from-env.mjs", "VM_ADMIN_TOKEN", "VM_ADMIN_TOKEN", "--remote"], {
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
  console.info("Done. Deploy once so the Worker sees the new secret, then run: node scripts/users.mjs list");
  process.exit(0);
}

const token = env.VM_ADMIN_TOKEN;
if (!token) {
  console.error("No VM_ADMIN_TOKEN in .env.local. Run: node scripts/users.mjs setup");
  process.exit(2);
}
const call = async (method, path, body) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`HTTP ${res.status}: ${json.message ?? "no message"}`);
    process.exit(1);
  }
  return json;
};

if (command === "list") {
  const { users, max } = await call("GET", "/api/admin/users");
  for (const u of users) {
    console.info(`${u.username.padEnd(16)} created ${time(u.createdAt)}   last sign-in ${time(u.lastSeenAt)}`);
    const addr = u.address
      ? `${u.address.street}, ${u.address.postalCode} -> ${u.address.hubName} (${u.address.city}, ${u.address.distanceKm} km)`
      : "not saved yet";
    const allergies =
      u.allergies === null ? "not told yet" : u.allergies.length === 0 ? "none" : u.allergies.join(", ");
    console.info(`  address:   ${addr}`);
    console.info(`  allergies: ${allergies}`);
    const orders = u.orders ?? [];
    if (orders.length === 0) {
      console.info(`  orders:    none`);
    } else {
      console.info(`  orders:    ${orders.length}`);
      for (const o of orders) {
        console.info(
          `    - ${o.id} (${time(o.placedAt)}) · ${dollars(o.totalCents)} · ${o.delivery} · ${o.summary}${o.addressText ? ` · to ${o.addressText}` : ""}`,
        );
      }
    }
  }
  console.info(`${users.length} of ${max} names used`);
} else if (command === "delete" && names.length) {
  console.info(`This deletes ${names.join(", ")}: the name and that shopper's cart, allergies and conversation. It cannot be undone.`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question('Type "delete" to confirm: ');
  rl.close();
  if (answer.trim() !== "delete") {
    console.info("Nothing deleted.");
    process.exit(0);
  }
  const { results } = await call("POST", "/api/admin/users/delete", { usernames: names });
  for (const r of results) console.info(`${r.username}: ${r.removed ? "deleted" : "not found (nothing to delete)"}`);
} else {
  console.error("Usage: node scripts/users.mjs setup | list | delete <name> [<name> ...]");
  process.exit(2);
}
