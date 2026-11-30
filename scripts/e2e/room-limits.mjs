#!/usr/bin/env node
// Room limits online (phase 2 Addendum A items 3, 4, 19: tested against one room): each username signs in
// and asks for a place in the room, all at the same moment. PASS when the room never holds more than
// 5 people, and everyone refused is told why and when the room opens again. Places taken here stay held
// until the room's hour ends, unless `--leave` is given (then every place taken is given back at the end).
// Usage: SITE_PASSWORD=... node scripts/e2e/room-limits.mjs <room key, e.g. west> [--leave] <username...>
import { BASE, logger } from "./chrome-session.mjs";

const args = process.argv.slice(2);
const room = args.shift();
const leave = args[0] === "--leave" ? Boolean(args.shift()) : false;
if (!room || args.length === 0 || !process.env.SITE_PASSWORD) {
  console.error("Usage: SITE_PASSWORD=... node scripts/e2e/room-limits.mjs <room key> [--leave] <username...>");
  process.exit(2);
}
const MAX_PEOPLE = 5;
const log = logger();

async function signIn(username) {
  const res = await fetch(`${BASE}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password: process.env.SITE_PASSWORD }) });
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  if (!res.ok || !cookie) throw new Error(`${username}: sign-in failed (HTTP ${res.status})`);
  return cookie;
}
const call = async (cookie, path, body) => {
  const res = await fetch(`${BASE}${path}`, { method: body ? "POST" : "GET", headers: { cookie, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return res.json();
};

const cookies = await Promise.all(args.map(signIn));
const roomCode = /^pub_([A-Z0-9]{3,5})_/.exec(room)?.[1] ?? "M5V";
const roomCity = /^\d/.test(roomCode) ? "san-francisco" : "toronto";
await Promise.all(
  cookies.map((c) =>
    call(c, "/api/profile/address", {
      city: roomCity,
      street: roomCity === "toronto" ? "123 Queen St W" : "450 Hayes St",
      postalCode: roomCode,
      hubCode: roomCode,
    }),
  ),
);
const results = await Promise.all(cookies.map((c) => call(c, "/api/rooms/enter", { room })));
results.forEach((r, i) => log(`${args[i]}: ${r.ok ? `in ${r.room.name} until ${new Date(r.room.endsAt).toLocaleTimeString("en-US", { timeZone: "America/Toronto" })}` : `refused: ${r.message}`}`));
const view = (await call(cookies[0], "/api/rooms")).rooms.find((r) => r.key === room);
log(`room now: ${JSON.stringify(view)}`);
const checks = {
  [`never more than ${MAX_PEOPLE} people`]: view.people <= MAX_PEOPLE,
  "every refusal says when the room opens again": results.every((r) => r.ok || /opens again at|held until/.test(r.message)),
  "a full room is shown as not open, with its reopen time": view.people < MAX_PEOPLE || (view.open === false && view.reopensAt === view.endsAt),
};
for (const [name, ok] of Object.entries(checks)) log(`${ok ? "PASS" : "FAIL"} ${name}`);
if (leave) {
  for (const [i, r] of results.entries()) {
    // oxlint-disable-next-line no-await-in-loop -- a handful of test users, one at a time
    if (r.ok) log(`${args[i]} leaves: ${JSON.stringify(await call(cookies[i], "/api/rooms/leave", {}))}`);
  }
}
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
