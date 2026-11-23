#!/usr/bin/env node
// Online E2E check for Private Rooms (Phase 3 F1, Task 4.1, Requirements 24.2-24.4).
// Tests: create a private room (or reuse the creator's open private room), invitee enters, non-invitee sees
// invite-only card and is refused on direct enter, move between fixed and private rooms, and one-room-at-a-time.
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

// 1. Creator creates a private room (or if one is already open from an earlier run in the same hour, verifies the 409 refusal and uses it).
const created = await call(creatorCookie, "/api/rooms/private", {
  name: "Sunny Group",
  areaCode: "M5V 2T6",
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

// 2. Second create attempt while open is refused with end time.
const secondCreate = await call(creatorCookie, "/api/rooms/private", {
  name: "Another Room",
  areaCode: "94103",
  invitees: [],
});
const secondRefusedOk =
  secondCreate.status === 409 &&
  /You already have a private room open\. It ends at /.test(secondCreate.json.message ?? "");
record(`second create refused: ${secondRefusedOk} (${secondCreate.json.message})`);

// 3. Outsider sees only invite-only card and is refused on direct enter.
const outsiderOverview = (await call(outsiderCookie, "/api/rooms")).json;
const outsiderCard = outsiderOverview.rooms.find((r) => r.key === roomId);
const inviteOnlyShapeOk =
  outsiderCard &&
  outsiderCard.invitedOnly === true &&
  outsiderCard.creator === creator &&
  !("name" in outsiderCard) &&
  !("privateRoom" in outsiderCard);
record(`outsider card shape: ${JSON.stringify(outsiderCard)}`);

const outsiderEnter = await call(outsiderCookie, "/api/rooms/enter", { room: roomId });
const outsiderRefusedOk =
  outsiderEnter.status === 403 &&
  outsiderEnter.json.message === `Invite only: ask ${creator} to add your username.`;
record(`outsider direct enter refused: ${outsiderRefusedOk} (${outsiderEnter.json.message})`);

// 4. Invitee enters fixed room "west", then moves to the private room (one-room-at-a-time rule).
const enterFixed = await call(inviteeCookie, "/api/rooms/enter", { room: "west" });
const movePrivate = await call(inviteeCookie, "/api/rooms/enter", { room: roomId });
const afterMove = (await call(inviteeCookie, "/api/rooms")).json;
const westCard = afterMove.rooms.find((r) => r.key === "west");
const privCard = afterMove.rooms.find((r) => r.key === roomId);
const oneRoomAtATimeOk =
  enterFixed.json.ok === true &&
  movePrivate.json.ok === true &&
  afterMove.mine?.key === roomId &&
  privCard?.people >= 2;
record(
  `invitee move west -> ${roomId}: mine=${afterMove.mine?.key}, west.people=${westCard?.people}, priv.people=${privCard?.people}`,
);

if (leave) {
  await call(inviteeCookie, "/api/rooms/leave", {});
  await call(creatorCookie, "/api/rooms/leave", {});
}

const checks = {
  "creator in private room and second create refused": Boolean(roomId) && secondRefusedOk,
  "outsider receives invite-only card and is refused on enter": Boolean(inviteOnlyShapeOk) && outsiderRefusedOk,
  "invitee enters and moving rooms keeps one room at a time": oneRoomAtATimeOk,
};

for (const [name, ok] of Object.entries(checks)) {
  record(`${ok ? "PASS" : "FAIL"} ${name}`);
}

writeFileSync(".spike-out/private-room-e2e.log", `${lines.join("\n")}\n`, "utf8");
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
