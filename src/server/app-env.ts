// Hono environment shared by the app and its helpers.
import type { Context } from "hono";

export type AppEnv = { Bindings: Env; Variables: { username: string } };
export type AppContext = Context<AppEnv>;
