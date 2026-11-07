#!/usr/bin/env node
// Task 11.2: hold one store connection open and idle, then read how long Durable Objects stayed awake.
// Usage: node scripts/e2e/idle-connection.mjs <cookie-file> <username> [minutes]
// Prints when it connected, every message and close, and exits after the given minutes (default 65).
import { readFileSync } from "node:fs";

const [jarPath, user, minutesArg] = process.argv.slice(2);
const minutes = Number(minutesArg ?? 65);
const base = process.env.WS_BASE ?? "wss://virtual-mart.phenomleads.workers.dev";
const c = readFileSync(jarPath, "utf8").split("\n").find((l) => l.includes("vm_session"))?.split("\t") ?? [];
const t0 = Date.now();
const stamp = () => `${new Date().toLocaleString("sv-SE", { timeZone: "America/Toronto" })} Toronto +${Math.round((Date.now() - t0) / 1000)}s`;
const ws = new WebSocket(`${base}/agents/shopper-agent/${user}`, { headers: { cookie: `${c[5]}=${c[6]}` } });
ws.addEventListener("open", () => console.info(`${stamp()} connected`));
ws.addEventListener("message", (e) => typeof e.data === "string" && console.info(`${stamp()} message ${String(e.data).slice(0, 80)}`));
ws.addEventListener("close", (e) => {
  console.info(`${stamp()} closed code=${e.code} reason=${e.reason}`);
  process.exit(0);
});
setTimeout(() => {
  console.info(`${stamp()} done after ${minutes} min; closing`);
  ws.close();
  setTimeout(() => process.exit(0), 2_000);
}, minutes * 60_000);
