// Virtual Mart Worker: API and agent routing. The React app is served as static assets.
// Every route except /api/health and /api/login needs a valid session (Requirement 1.3).
import { routeAgentRequest } from "agents";
import { Hono } from "hono";
import type { AppContext, AppEnv } from "./app-env";
import { z } from "zod";
import { lookupArea } from "../shared/area-lookup";
import { normalizeUsername } from "../shared/username";
import { loadProducts } from "./catalog-repo";
import { passwordMatches } from "./password";
import { ALLERGENS } from "../shared/catalog";
import { cityTime } from "../shared/orders";
import {
  activePrivateRoomRefusal,
  checkedOutRoomRefusal,
  CURATED_AREA_REFUSAL,
  curatedArea,
  inviteOnlyRefusal,
  isAnyRoomId,
  normalizeRoomName,
  publicRoomNearbyRefusal,
  ROOM_INVITEES_REFUSAL,
  ROOM_MAX_INVITEES,
  ROOM_MAX_PEOPLE,
  ROOM_MEETING_FAILED_REFUSAL,
  ROOM_NAME_REFUSAL,
} from "../shared/rooms";
import { MAX_TABS_PER_USERNAME, MAX_TABS_TOTAL, MAX_USERNAMES } from "./registry";
import { adminAuthorized } from "./admin";
import { appConfig, createMeeting } from "./realtime";
import { endSession, readSession, startSession } from "./session";

export { Registry } from "./registry";
export { ShopperAgent } from "./shopper-agent";


export const app = new Hono<AppEnv>();

app.get("/api/health", (c) => c.json({ ok: true }));

const LoginBody = z.object({ password: z.string().max(200), username: z.string().max(100) });

const LOGIN_ERRORS = {
  wrong_password: "That site password is not right. Please check it and try again.",
  bad_username: "Your name for the store needs at least 7 English letters or numbers, with no spaces, dashes, underscores or other symbols. For example: margaret1.",
  locked: "Too many wrong passwords from this computer. Please wait 15 minutes and try again.",
  store_full: `The store is full: it already has ${MAX_USERNAMES} shoppers. Please use one of the existing names.`,
} as const;

app.post("/api/login", async (c) => {
  const body = LoginBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ ok: false, message: LOGIN_ERRORS.bad_username }, 400);
  const username = normalizeUsername(body.data.username);
  if (!username) return c.json({ ok: false, message: LOGIN_ERRORS.bad_username }, 400);
  const [expected, key] = await Promise.all([c.env.SITE_PASSWORD.get(), c.env.SESSION_KEY.get()]);
  const passwordOk = await passwordMatches(body.data.password, expected, key);
  const ip = c.req.header("cf-connecting-ip") ?? "local";
  const result = await c.env.Registry.getByName("main").signIn(username, ip, passwordOk, Date.now());
  if (!result.ok) return c.json({ ok: false, message: LOGIN_ERRORS[result.reason] }, result.reason === "locked" ? 429 : 401);
  await startSession(c, username);
  return c.json({ ok: true, username, isNew: result.isNew });
});

app.post("/api/logout", (c) => {
  endSession(c);
  return c.json({ ok: true });
});

// Admin (D67): list and delete usernames. Called only by scripts/users.mjs with the admin token
// (Secrets Store VM_ADMIN_TOKEN); never by the store page. Registered before the session check.
const AdminDelete = z.object({ usernames: z.array(z.string().max(100)).min(1).max(15) });

app.use("/api/admin/*", async (c, next) => {
  if (!(await adminAuthorized(c.req.header("authorization"), c.env.ADMIN_TOKEN))) return c.json({ ok: false, message: "Not allowed." }, 403);
  await next();
});

app.get("/api/admin/users", async (c) => c.json({ ok: true, max: MAX_USERNAMES, users: await c.env.Registry.getByName("main").listUsers() }));

app.post("/api/admin/users/delete", async (c) => {
  const body = AdminDelete.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ ok: false, message: "Send { usernames: [...] }." }, 400);
  const registry = c.env.Registry.getByName("main");
  const results: { username: string; removed: boolean }[] = [];
  for (const raw of body.data.usernames) {
    const username = normalizeUsername(raw);
    if (!username) {
      results.push({ username: raw, removed: false });
      continue;
    }
    try {
      // oxlint-disable-next-line no-await-in-loop -- one shopper at a time keeps the log readable; at most 15
      await c.env.ShopperAgent.getByName(username).forgetShopper();
    } catch (err) {
      // destroy() ends the object right after it returns, which can surface here as an error.
      console.info(JSON.stringify({ event: "forget_shopper_returned", username, cause: String(err) }));
    }
    // oxlint-disable-next-line no-await-in-loop
    results.push({ username, removed: await registry.removeUser(username) });
  }
  console.info(JSON.stringify({ event: "admin_delete", results }));
  return c.json({ ok: true, results });
});

// Everything below needs a session.
app.use("/api/*", async (c, next) => {
  if (c.req.path.startsWith("/api/admin/")) return next();
  const username = await readSession(c);
  if (!username) return c.json({ ok: false, message: "Please sign in." }, 401);
  c.set("username", username);
  await next();
});

app.get("/api/session", (c) => c.json({ ok: true, username: c.get("username") }));

app.get("/api/catalog", async (c) => c.json({ ok: true, products: await loadProducts(c.env.DB) }));

// ---- Unified Public and Private rooms (Toronto & San Francisco) ------------------------------------
const RoomBody = z.object({ room: z.string().max(80) });
const PublicRoomBody = z.object({
  areaCode: z.string(),
});
const PrivateRoomBody = z.object({
  name: z.string(),
  areaCode: z.string(),
  invitees: z.array(z.string()).default([]),
});
const AllowPrivateBody = z.object({
  roomId: z.string().min(1).max(80),
  username: z.string().min(1).max(100),
});
const NO_ROOM = "Choose a room first to talk with your neighbors. Rooms are on your dashboard.";
const ENTER_REFUSED = {
  full: (room: string, at: string) => `${room} is full: ${ROOM_MAX_PEOPLE} neighbors are in it. It ends at ${at}.`,
  last_call: (room: string, at: string) =>
    `${room} takes no new neighbors in the last 10 minutes of its hour. It ends at ${at}.`,
  checked_out: (room: string, at: string) => checkedOutRoomRefusal(room, at),
} as const;

app.get("/api/rooms", async (c) => c.json({ ok: true, ...(await c.env.Registry.getByName("main").roomsOverview(c.get("username"), Date.now())) }));

app.get("/api/rooms/mine", async (c) => c.json({ ok: true, detail: await c.env.Registry.getByName("main").roomDetail(c.get("username"), Date.now()) }));

app.post("/api/rooms/public", async (c) => {
  const body = PublicRoomBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ ok: false, field: "areaCode", message: CURATED_AREA_REFUSAL }, 400);

  const area = curatedArea(body.data.areaCode);
  if (!area) return c.json({ ok: false, field: "areaCode", message: CURATED_AREA_REFUSAL }, 400);

  const center = lookupArea(area.code);
  if (!center) return c.json({ ok: false, field: "areaCode", message: CURATED_AREA_REFUSAL }, 400);

  const roomArea = { code: area.code, label: area.name, city: area.city, lat: center.lat, lng: center.lon };
  const username = c.get("username");
  const now = Date.now();
  const registry = c.env.Registry.getByName("main");

  const eligible = await registry.canCreatePublicRoom(username, roomArea, now);
  if (!eligible.ok) {
    if (eligible.reason === "nearby_open") {
      return c.json(
        {
          ok: false,
          field: "existing",
          existingRoomId: eligible.existingRoomId,
          message: publicRoomNearbyRefusal(
            eligible.existingName,
            eligible.existingOpen,
            cityTime(eligible.endsAt, eligible.city),
            eligible.distanceKm,
          ),
        },
        409,
      );
    }
    return c.json({ ok: false, field: null, message: checkedOutRoomRefusal(eligible.room, cityTime(eligible.endsAt, eligible.city)) }, 409);
  }

  let meetingId = await registry.areaMeetingFor(area.code);
  if (!meetingId) {
    try {
      meetingId = await createMeeting(await appConfig(c.env), `Virtual Mart: ${area.name}`);
      await registry.saveAreaMeeting(area.code, meetingId, now);
    } catch (err) {
      console.error(JSON.stringify({ event: "public_room_meeting_failed", areaCode: area.code, cause: String(err) }));
      return c.json({ ok: false, field: null, message: ROOM_MEETING_FAILED_REFUSAL }, 503);
    }
  }

  const created = await registry.createPublicRoom(username, area.name, roomArea, meetingId, now);
  if (!created.ok) {
    if (created.reason === "nearby_open") {
      return c.json(
        {
          ok: false,
          field: "existing",
          existingRoomId: created.existingRoomId,
          message: publicRoomNearbyRefusal(
            created.existingName,
            created.existingOpen,
            cityTime(created.endsAt, created.city),
            created.distanceKm,
          ),
        },
        409,
      );
    }
    return c.json({ ok: false, field: null, message: checkedOutRoomRefusal(created.room, cityTime(created.endsAt, created.city)) }, 409);
  }

  await c.env.ShopperAgent.getByName(username).roomChanged(created.room.key);
  return c.json({ ok: true, room: created.room });
});

app.post("/api/rooms/private", async (c) => {
  const body = PrivateRoomBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ ok: false, field: "name", message: ROOM_NAME_REFUSAL }, 400);

  const nameCheck = normalizeRoomName(body.data.name);
  if (!nameCheck.ok) return c.json({ ok: false, field: "name", message: nameCheck.message }, 400);

  const area = curatedArea(body.data.areaCode);
  if (!area) return c.json({ ok: false, field: "areaCode", message: CURATED_AREA_REFUSAL }, 400);

  const center = lookupArea(area.code);
  if (!center) return c.json({ ok: false, field: "areaCode", message: CURATED_AREA_REFUSAL }, 400);

  const rawInvitees = body.data.invitees.map((s) => s.trim()).filter((s) => s.length > 0);
  if (rawInvitees.length > ROOM_MAX_INVITEES) {
    return c.json({ ok: false, field: "invitees", message: ROOM_INVITEES_REFUSAL }, 400);
  }
  const invitees: string[] = [];
  for (const raw of rawInvitees) {
    const clean = normalizeUsername(raw);
    if (!clean) {
      return c.json({ ok: false, field: "invitees", message: LOGIN_ERRORS.bad_username }, 400);
    }
    invitees.push(clean);
  }

  const username = c.get("username");
  const now = Date.now();
  const registry = c.env.Registry.getByName("main");

  const eligible = await registry.canCreatePrivateRoom(username, now);
  if (!eligible.ok) {
    if (eligible.reason === "already_open") {
      return c.json(
        {
          ok: false,
          field: "existing",
          existingRoomId: eligible.existingRoomId,
          message: activePrivateRoomRefusal(cityTime(eligible.endsAt, eligible.city)),
        },
        409,
      );
    }
    return c.json({ ok: false, field: null, message: checkedOutRoomRefusal(eligible.room, cityTime(eligible.endsAt, eligible.city)) }, 409);
  }

  let meetingId = await registry.meetingFor(username);
  if (!meetingId) {
    try {
      meetingId = await createMeeting(await appConfig(c.env), `Virtual Mart: ${username}`);
      await registry.saveMeeting(username, meetingId, now);
    } catch (err) {
      console.error(JSON.stringify({ event: "private_room_meeting_failed", username, cause: String(err) }));
      return c.json({ ok: false, field: null, message: ROOM_MEETING_FAILED_REFUSAL }, 503);
    }
  }

  const created = await registry.createPrivateRoom(
    username,
    nameCheck.name,
    { code: area.code, label: area.name, city: area.city, lat: center.lat, lng: center.lon },
    invitees,
    meetingId,
    now,
  );
  if (!created.ok) {
    if (created.reason === "already_open") {
      return c.json(
        {
          ok: false,
          field: "existing",
          existingRoomId: created.existingRoomId,
          message: activePrivateRoomRefusal(cityTime(created.endsAt, created.city)),
        },
        409,
      );
    }
    return c.json({ ok: false, field: null, message: checkedOutRoomRefusal(created.room, cityTime(created.endsAt, created.city)) }, 409);
  }

  await c.env.ShopperAgent.getByName(username).roomChanged(created.room.key);
  return c.json({ ok: true, room: created.room });
});

app.post("/api/rooms/private/allow", async (c) => {
  const body = AllowPrivateBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ ok: false, message: LOGIN_ERRORS.bad_username }, 400);
  const res = await c.env.Registry.getByName("main").allowInPrivateRoom(
    c.get("username"),
    body.data.roomId,
    body.data.username,
    Date.now(),
  );
  if (!res.ok) {
    const status = res.reason === "bad_username" ? 400 : res.reason === "not_creator" ? 403 : 404;
    return c.json({ ok: false, message: res.message }, status);
  }
  return c.json({ ok: true, username: res.username });
});

app.post("/api/rooms/enter", async (c) => {
  const body = RoomBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success || !isAnyRoomId(body.data.room)) return c.json({ ok: false, message: "That room does not exist. Choose one of the rooms on your dashboard." }, 400);
  const username = c.get("username");
  const result = await c.env.Registry.getByName("main").enterRoom(username, body.data.room, Date.now());
  if (!result.ok) {
    if (result.reason === "not_invited") {
      return c.json({ ok: false, message: inviteOnlyRefusal(result.creator ?? "the creator"), reopensAt: null }, 403);
    }
    if (result.reason === "not_found") {
      return c.json({ ok: false, message: "That room is closed or does not exist.", reopensAt: null }, 404);
    }
    return c.json(
      {
        ok: false,
        message: ENTER_REFUSED[result.reason](
          result.room,
          result.reopensAt ? cityTime(result.reopensAt, result.city) : "the end of its hour",
        ),
        reopensAt: result.reopensAt,
      },
      409,
    );
  }
  await c.env.ShopperAgent.getByName(username).roomChanged(result.room.key); // leaves another room's voice chat
  return c.json({ ok: true, room: result.room });
});

app.post("/api/rooms/leave", async (c) => {
  const username = c.get("username");
  const left = await c.env.Registry.getByName("main").leaveRoom(username, Date.now());
  if (left) await c.env.ShopperAgent.getByName(username).roomChanged(null);
  return left ? c.json({ ok: true }) : c.json({ ok: false, message: "You can't leave now: you are not in a room, or you already placed an order there (orders are final)." }, 409);
});

// Block party join token. Only for a shopper who holds a place in an active room.
app.post("/api/room/token", async (c) => {
  const username = c.get("username");
  const registry = c.env.Registry.getByName("main");
  const { mine } = await registry.roomsOverview(username, Date.now());
  if (!mine) return c.json({ ok: false, reason: "no_room", message: NO_ROOM }, 409);
  const saved = mine.privateRoom
    ? await registry.meetingFor(mine.privateRoom.creator)
    : await registry.areaMeetingFor(mine.area.code);
  if (!saved) {
    return c.json({ ok: false, message: "The block party is not available right now. Please try again in a minute." }, 503);
  }
  try {
    const join = await c.env.ShopperAgent.getByName(username).joinRoom(mine.key, mine.endsAt, saved);
    if (!join.ok) {
      if (join.reason === "ended") return c.json({ ok: false, reason: "no_room", message: NO_ROOM }, 409);
      return c.json({ ok: false, message: "That's a lot of block party visits for one hour. Please take a break and try again later." }, 429);
    }
    return c.json({ ok: true, token: join.token, room: mine });
  } catch (err) {
    console.error(JSON.stringify({ event: "room_join_failed", room: mine.key, cause: String(err) }));
    return c.json({ ok: false, message: "The block party is not available right now. Please try again in a minute." }, 503);
  }
});

app.post("/api/room/leave", async (c) => {
  await c.env.ShopperAgent.getByName(c.get("username")).leaveRoom();
  return c.json({ ok: true });
});

// ---- Dashboard (D92): orders and allergies --------------------------------------------------------
const ProfileBody = z.object({ allergies: z.array(z.enum(ALLERGENS)).max(ALLERGENS.length) });

app.get("/api/orders", async (c) => c.json({ ok: true, orders: await c.env.ShopperAgent.getByName(c.get("username")).getOrderViews() }));

app.get("/api/profile", async (c) => c.json({ ok: true, ...(await c.env.ShopperAgent.getByName(c.get("username")).getProfile()) }));

app.post("/api/profile", async (c) => {
  const body = ProfileBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ ok: false, message: "Those allergies could not be saved. Please choose from the list and try again." }, 400);
  return c.json({ ok: true, allergies: await c.env.ShopperAgent.getByName(c.get("username")).setAllergies(body.data.allergies) });
});

/**
 * Whether a store tab may open (Requirement 1.6, Addendum A item 16). The shopper's own tab is always let
 * in: it replaces the old one (ShopperAgent.onConnect, MAX_TABS_PER_USERNAME), so it adds no tab. Others
 * count against the 20 tabs in all.
 */
async function admitTab(env: Env, username: string): Promise<string | null> {
  const [own, total] = await Promise.all([env.ShopperAgent.getByName(username).connectionCount(), env.Registry.getByName("main").totalTabs(Date.now())]);
  if (own < MAX_TABS_PER_USERNAME && total >= MAX_TABS_TOTAL) return "Virtual Mart is busy: 20 tabs are open. Please try again in a few minutes.";
  return null;
}

// Asked by the store page before it connects, so it can explain a refusal instead of retrying.
app.get("/api/store/admit", async (c) => {
  const refusal = await admitTab(c.env, c.get("username"));
  return refusal ? c.json({ ok: false, message: refusal }, 429) : c.json({ ok: true });
});

// The shopper may only open their own ShopperAgent: the instance name in the URL must be their username.
// New WebSocket connections are also checked against the tab limits (backstop for the page's own check).
async function authorizeAgent(c: AppContext, request: Request, route: { className: string; name: string }): Promise<Response | undefined> {
  const username = await readSession(c);
  if (!username) return new Response("Please sign in.", { status: 401 });
  if (route.className !== "ShopperAgent" || route.name !== username) return new Response("Forbidden", { status: 403 });
  if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
    const refusal = await admitTab(c.env, username);
    if (refusal) return new Response(refusal, { status: 429 });
  }
  return undefined;
}

app.all("/agents/*", async (c) => {
  const response = await routeAgentRequest(c.req.raw, c.env, {
    onBeforeConnect: (req, route) => authorizeAgent(c, req, route),
    onBeforeRequest: (req, route) => authorizeAgent(c, req, route),
  });
  return response ?? c.text("Not found", 404);
});

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
