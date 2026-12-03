// Typed calls to the Worker API.
import type { Allergen, Product } from "../shared/catalog";
import type { OrderView } from "../shared/orders";
import type { AnyRoomId, CityId, DeliveryAddress, HubOption, MyRoom, PrivateRoomId, RoomDetail, RoomOverviewItem } from "../shared/rooms";

export type PrivateRoomField = "name" | "areaCode" | "invitees" | "existing" | "address" | "city" | "street" | "postalCode" | "hubCode" | null;
type Fail = {
  ok: false;
  message: string;
  reason?: string;
  reopensAt?: number | null;
  field?: PrivateRoomField;
  existingRoomId?: AnyRoomId;
};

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

const hasSignedInCookie = (): boolean => {
  if (typeof document === "undefined") return true;
  return /(?:^|;\s*)vm_signed_in=1(?:;|$)/.test(document.cookie);
};

export const api = {
  login: (username: string, password: string) => call<{ username: string; isNew?: boolean }>("/api/login", post({ username, password })),
  logout: () => call<object>("/api/logout", { method: "POST" }),
  session: (): Promise<({ ok: true } & { username: string }) | Fail> =>
    hasSignedInCookie() ? call<{ username: string }>("/api/session") : Promise.resolve({ ok: false, message: "Please sign in." }),
  catalog: () => call<{ products: Product[] }>("/api/catalog"),
  storeAdmit: () => call<object>("/api/store/admit"),
  // Neighborhood rooms (Addendum A), Private rooms (Phase 3 F1), and the voice chat of the shopper's room.
  rooms: () => call<{ rooms: RoomOverviewItem[]; mine: MyRoom | null }>("/api/rooms"),
  myRoom: () => call<{ detail: RoomDetail | null }>("/api/rooms/mine"),
  enterRoom: (room: AnyRoomId) => call<{ room: MyRoom }>("/api/rooms/enter", post({ room })),
  leaveRoom: () => call<object>("/api/rooms/leave", { method: "POST" }),
  createPublicRoom: (input: { areaCode: string }) => call<{ room: MyRoom }>("/api/rooms/public", post(input)),
  createPrivateRoom: (input: { name: string; areaCode: string; invitees: string[] }) =>
    call<{ room: MyRoom }>("/api/rooms/private", post(input)),
  allowInPrivateRoom: (roomId: PrivateRoomId, username: string) =>
    call<{ username: string }>("/api/rooms/private/allow", post({ roomId, username })),
  roomToken: () => call<{ token: string; room: MyRoom; visit?: number }>("/api/room/token", { method: "POST" }),
  roomLeave: (visit?: number) =>
    call<object>("/api/room/leave", {
      method: "POST",
      body: JSON.stringify(visit === undefined ? {} : { visit }),
      keepalive: true,
    }),
  // Dashboard (D92).
  orders: () => call<{ orders: OrderView[] }>("/api/orders"),
  profile: () => call<{ allergies: Allergen[] | null; address: DeliveryAddress | null }>("/api/profile"),
  saveAllergies: (allergies: Allergen[]) => call<{ allergies: Allergen[] }>("/api/profile", post({ allergies })),
  suggestHub: (city: CityId, postalCode: string) =>
    call<{ city: CityId; postalCode: string; lookupKey: string; closestHubCode: string; hubs: HubOption[] }>(
      "/api/profile/suggest-hub",
      post({ city, postalCode }),
    ),
  saveAddress: (input: { city: CityId; street: string; postalCode: string; hubCode?: string }) =>
    call<{ address: DeliveryAddress; hubs: HubOption[]; leftRoomName: string | null }>("/api/profile/address", post(input)),
};
