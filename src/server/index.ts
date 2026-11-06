// Virtual Mart Worker: API and agent routing. The React app is served as static assets.
// Every route except /api/health and /api/login needs a valid session (Requirement 1.3).
import { routeAgentRequest } from "agents";
import { Hono } from "hono";
import type { AppContext, AppEnv } from "./app-env";
import { z } from "zod";
import { normalizeUsername } from "../shared/username";
import { loadProducts } from "./catalog-repo";
import { passwordMatches } from "./password";
import { endSession, readSession, startSession } from "./session";

export { Registry } from "./registry";
export { ShopperAgent } from "./shopper-agent";


export const app = new Hono<AppEnv>();

app.get("/api/health", (c) => c.json({ ok: true }));

const LoginBody = z.object({ password: z.string().max(200), username: z.string().max(100) });

const LOGIN_ERRORS = {
  wrong_password: "That site password is not right. Please check it and try again.",
  bad_username: "Your name for the store needs at least 7 letters or numbers, with no spaces.",
  locked: "Too many wrong passwords from this computer. Please wait 15 minutes and try again.",
  store_full: "The store is full: it already has 10 shoppers. Please use one of the existing names.",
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
  return c.json({ ok: true, username });
});

app.post("/api/logout", (c) => {
  endSession(c);
  return c.json({ ok: true });
});

// Everything below needs a session.
app.use("/api/*", async (c, next) => {
  const username = await readSession(c);
  if (!username) return c.json({ ok: false, message: "Please sign in." }, 401);
  c.set("username", username);
  await next();
});

app.get("/api/session", (c) => c.json({ ok: true, username: c.get("username") }));

app.get("/api/catalog", async (c) => c.json({ ok: true, products: await loadProducts(c.env.DB) }));

// The shopper may only open their own ShopperAgent: the instance name in the URL must be their username.
async function authorizeAgent(c: AppContext, route: { className: string; name: string }): Promise<Response | undefined> {
  const username = await readSession(c);
  if (!username) return new Response("Please sign in.", { status: 401 });
  if (route.className !== "ShopperAgent" || route.name !== username) return new Response("Forbidden", { status: 403 });
  return undefined;
}

app.all("/agents/*", async (c) => {
  const response = await routeAgentRequest(c.req.raw, c.env, {
    onBeforeConnect: (_req, route) => authorizeAgent(c, route),
    onBeforeRequest: (_req, route) => authorizeAgent(c, route),
  });
  return response ?? c.text("Not found", 404);
});

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
