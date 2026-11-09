// Typed calls to the Worker API.
import type { Allergen, Product } from "../shared/catalog";
import type { OrderView } from "../shared/orders";
import type { MyRoom, RoomDetail, RoomKey, RoomView } from "../shared/rooms";

type Fail = { ok: false; message: string; reason?: string; reopensAt?: number | null };

async function call<T>(path: string, init?: RequestInit): Promise<({ ok: true } & T) | Fail> {
  try {
    const res = await fetch(path, { credentials: "same-origin", ...init, headers: { "content-type": "application/json", ...init?.headers } });
    const body = (await res.json()) as ({ ok: true } & T) | Fail;
    return body;
  } catch {
    return { ok: false, message: "Can't reach Virtual Mart. Check your internet connection and try again." };
  }
}

const post = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

export const api = {
  login: (username: string, password: string) => call<{ username: string }>("/api/login", post({ username, password })),
  logout: () => call<object>("/api/logout", { method: "POST" }),
  session: () => call<{ username: string }>("/api/session"),
  catalog: () => call<{ products: Product[] }>("/api/catalog"),
  storeAdmit: () => call<object>("/api/store/admit"),
  // Neighborhood rooms (Addendum A) and the voice chat of the shopper's room.
  rooms: () => call<{ rooms: RoomView[]; mine: MyRoom | null }>("/api/rooms"),
  myRoom: () => call<{ detail: RoomDetail | null }>("/api/rooms/mine"),
  enterRoom: (room: RoomKey) => call<{ room: MyRoom }>("/api/rooms/enter", post({ room })),
  leaveRoom: () => call<object>("/api/rooms/leave", { method: "POST" }),
  roomToken: () => call<{ token: string; room: MyRoom }>("/api/room/token", { method: "POST" }),
  roomLeave: () => call<object>("/api/room/leave", { method: "POST" }),
  // Dashboard (D92).
  orders: () => call<{ orders: OrderView[] }>("/api/orders"),
  profile: () => call<{ allergies: Allergen[] | null }>("/api/profile"),
  saveAllergies: (allergies: Allergen[]) => call<{ allergies: Allergen[] }>("/api/profile", post({ allergies })),
};
