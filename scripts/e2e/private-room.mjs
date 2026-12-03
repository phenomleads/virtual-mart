#!/usr/bin/env node
// Online E2E check for Unified Public & Private Rooms (Phase 3 F1 + Toronto/SF unification).
// Tests: create a private room with curated code, second private room refused, non-invitee sees invite-only
// card and is refused on direct enter, 10 km public-room overlap refusal suggests existing room, and moving
// from a public room to a private room enforces one-room-at-a-time.
// Usage: SITE_PASSWORD=... node scripts/e2e/private-room.mjs [--leave] [creator invitee outsider]
import { writeFileSync } from "node:fs";
import { BASE, logger } from "./chrome-session.mjs";

const args = process.argv.slice(2);
const leave = args[0] === "--leave" ? Boolean(args.shift()) : true;
const [creator = "evaluser1", invitee = "evaluser2", outsider = "evaluser3"] = args;

if (!process.env.SITE_PASSWORD) {
  console.error("Usage: SITE_PASSWORD=... node scripts/e2e/private-room.mjs [--leave] [creator invitee outsider]");
  process.exit(2);
}

const log = logger();
const lines = [];
const record = (msg) => {
  lines.push(msg);
  log(msg);
};

async function signIn(username) {
  const res = await fetch(`${BASE}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password: process.env.SITE_PASSWORD }),
  });
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  if (!res.ok || !cookie) throw new Error(`${username}: sign-in failed (HTTP ${res.status})`);
  return cookie;
}

async function call(cookie, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: body ? "POST" : "GET",
    headers: { cookie, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, json: await res.json() };
}

const [creatorCookie, inviteeCookie, outsiderCookie] = await Promise.all([
  signIn(creator),
  signIn(invitee),
  signIn(outsider),
]);

await Promise.all([
  call(creatorCookie, "/api/profile/address", {
    city: "toronto",
    street: "123 Queen St W, Apt 4B",
    postalCode: "M5H 2M9",
    hubCode: "M5V",
  }),
  call(inviteeCookie, "/api/profile/address", {
    city: "toronto",
    street: "200 Bay St, Suite 8",
    postalCode: "M5V",
    hubCode: "M5V",
  }),
  call(outsiderCookie, "/api/profile/address", {
    city: "toronto",
    street: "1900 Queen St E",
    postalCode: "M4E 1E6",
    hubCode: "M4E",
  }),
]);

// 1. Creator creates a private room (or reuses an already-open one from this hour).
const created = await call(creatorCookie, "/api/rooms/private", {
  name: "Sunny Group",
  areaCode: "M5V",
  invitees: [invitee],
});
let roomId;
if (created.json.ok) {
  roomId = created.json.room.key;
  record(`create private room: CREATED ${roomId} (${created.json.room.name})`);
} else {
  record(`create private room answered ${created.status}: ${created.json.message}`);
  const overview = (await call(creatorCookie, "/api/rooms")).json;
  const openOwned = overview.rooms.find((r) => !r.invitedOnly && r.privateRoom?.creator === creator);
  if (!openOwned) throw new Error(`Could not create or find open private room for ${creator}`);
  roomId = openOwned.key;
  await call(creatorCookie, "/api/rooms/private/allow", { roomId, username: invitee });
  await call(creatorCookie, "/api/rooms/enter", { room: roomId });
}

// 2. Second private-room create attempt while open is refused with end time.
const secondCreate = await call(creatorCookie, "/api/rooms/private", {
  name: "Another Room",
  areaCode: "M5V",
  invitees: [],
});
const secondRefusedOk =
  secondCreate.status === 409 &&
  /You already have a private room open\. It ends at /.test(secondCreate.json.message ?? "");
record(`second create refused: ${secondRefusedOk} (${secondCreate.json.message})`);

// 3. Outsider does NOT see uninvited private rooms in /api/rooms and is refused on direct enter (403).
const outsiderOverview = (await call(outsiderCookie, "/api/rooms")).json;
const outsiderCard = outsiderOverview.rooms.find((r) => r.key === roomId);
const hiddenFromOutsiderOk = outsiderCard === undefined;
record(`outsider hidden from uninvited private room: ${hiddenFromOutsiderOk}`);

const outsiderEnter = await call(outsiderCookie, "/api/rooms/enter", { room: roomId });
const outsiderRefusedOk =
  outsiderEnter.status === 403 &&
  outsiderEnter.json.message === `Invite only: ask ${creator} to add your username.`;
record(`outsider direct enter refused: ${outsiderRefusedOk} (${outsiderEnter.json.message})`);

// 4. Invitee starts/enters public room M5V, outsider is blocked within 10 km (M4E, 9.9 km), then invitee moves to private room.
const startPub = await call(inviteeCookie, "/api/rooms/public", { areaCode: "M5V" });
let pubRoomId = startPub.json.ok ? startPub.json.room.key : startPub.json.existingRoomId;
let inPublicOk = Boolean(startPub.json.ok);
if (!inPublicOk && pubRoomId) {
  const enterPub = await call(inviteeCookie, "/api/rooms/enter", { room: pubRoomId });
  inPublicOk = enterPub.json.ok === true;
}

const overlapCreate = await call(outsiderCookie, "/api/rooms/public", { areaCode: "M4E" });
const overlapRefusedOk =
  overlapCreate.status === 409 &&
  Boolean(overlapCreate.json.existingRoomId) &&
  /already open/.test(overlapCreate.json.message ?? "");
record(`10 km public overlap refused (M4E near M5V): ${overlapRefusedOk} (${overlapCreate.json.message})`);

const movePrivate = await call(inviteeCookie, "/api/rooms/enter", { room: roomId });
const afterMove = (await call(inviteeCookie, "/api/rooms")).json;
const pubCard = pubRoomId ? afterMove.rooms.find((r) => r.key === pubRoomId) : null;
const privCard = afterMove.rooms.find((r) => r.key === roomId);
const oneRoomAtATimeOk =
  inPublicOk &&
  movePrivate.json.ok === true &&
  afterMove.mine?.key === roomId &&
  (privCard?.people ?? 0) >= 2;
record(
  `invitee move ${pubRoomId ?? "pub"} -> ${roomId}: mine=${afterMove.mine?.key}, pub.people=${pubCard?.people ?? 0}, priv.people=${privCard?.people}`,
);

if (leave) {
  await call(inviteeCookie, "/api/rooms/leave", {});
  await call(creatorCookie, "/api/rooms/leave", {});
}

const checks = {
  "creator in private room and second create refused": Boolean(roomId) && secondRefusedOk,
  "outsider cannot see uninvited private room and is refused on direct enter": hiddenFromOutsiderOk && outsiderRefusedOk,
  "10 km public overlap guard refuses nearby duplicate and suggests open room": overlapRefusedOk,
  "invitee enters public room then moves to private room (one room at a time)": oneRoomAtATimeOk,
};

for (const [name, ok] of Object.entries(checks)) {
  record(`${ok ? "PASS" : "FAIL"} ${name}`);
}

writeFileSync(".spike-out/private-room-e2e.log", `${lines.join("\n")}\n`, "utf8");
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
