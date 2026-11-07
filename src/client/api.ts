// Typed calls to the Worker API.
import type { Product } from "../shared/catalog";

type Fail = { ok: false; message: string };

async function call<T>(path: string, init?: RequestInit): Promise<({ ok: true } & T) | Fail> {
  try {
    const res = await fetch(path, { credentials: "same-origin", ...init, headers: { "content-type": "application/json", ...init?.headers } });
    const body = (await res.json()) as ({ ok: true } & T) | Fail;
    return body;
  } catch {
    return { ok: false, message: "Can't reach Virtual Mart. Check your internet connection and try again." };
  }
}

export const api = {
  login: (username: string, password: string) => call<{ username: string }>("/api/login", { method: "POST", body: JSON.stringify({ username, password }) }),
  logout: () => call<object>("/api/logout", { method: "POST" }),
  session: () => call<{ username: string }>("/api/session"),
  catalog: () => call<{ products: Product[] }>("/api/catalog"),
  storeAdmit: () => call<object>("/api/store/admit"),
  roomToken: () => call<{ token: string }>("/api/room/token", { method: "POST" }),
  roomLeave: () => call<object>("/api/room/leave", { method: "POST" }),
};
