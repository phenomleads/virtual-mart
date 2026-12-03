// DashboardModel: data and timers for the dashboard page (D92, Addendum A items 2, 4, 17, 18; Phase 3 F1).
// React reads a snapshot (useSyncExternalStore). Two one-shot timers, both capped by a room's end (at most
// 1 hour): the minute clock while any room has a clock, and the reopen notice for a room that is full or in
// last call. No server timer: the reopen time is known when the rooms are read.
import type { Allergen } from "../../shared/catalog";
import type { OrderView } from "../../shared/orders";
import {
  isInvitedOnlyRoom,
  ROOM_HOUR_MS,
  SAMPLE_DELIVERY_ADDRESSES,
  type AnyRoomId,
  type CityId,
  type DeliveryAddress,
  type HubOption,
  type MyRoom,
  type PrivateRoomId,
  type RoomOverviewItem,
  type RoomView,
} from "../../shared/rooms";
import { TimerRegistry } from "../../shared/timers";
import { api, type PrivateRoomField } from "../api";
import { Announcer } from "../status/announcer";

const MINUTE_MS = 60_000;
/** Read by the screen reader once when the Dashboard opens (user, 2026-11-30). */
export const DASHBOARD_GREETING =
  "Welcome to your dashboard. Please update your delivery address and choose a room, so you can share the delivery fee with neighbors, before you go shopping in the store.";
/** Timer-started reloads of the rooms since the last visit or click (each reload may start one more hour of timers). */
const MAX_AUTO_RELOADS = 4;
/** Read the orders a few seconds after a room hour ends, so the server already counts it as final. */
const ORDERS_FINAL_GRACE_MS = 5_000;

export type DashboardSnapshot = {
  loaded: boolean;
  rooms: RoomOverviewItem[];
  mine: MyRoom | null;
  orders: OrderView[];
  allergies: Allergen[] | null;
  address: DeliveryAddress | null;
  hubOptions: Partial<Record<CityId, HubOption[]>>;
  /** The time the room clocks were last worked out. */
  clock: number;
  busy: boolean;
  problem: string | null;
  problemField: PrivateRoomField;
  /** The last thing that went well ("Allergies saved."), shown next to the control. */
  note: string | null;
};

export class DashboardModel {
  readonly announcer = new Announcer();
  #snap: DashboardSnapshot = {
    loaded: false,
    rooms: [],
    mine: null,
    orders: [],
    allergies: null,
    address: null,
    hubOptions: {},
    clock: 0,
    busy: false,
    problem: null,
    problemField: null,
    note: null,
  };
  readonly #listeners = new Set<() => void>();
  readonly #timers = new TimerRegistry();
  #open = false;

  subscribe = (fn: () => void): (() => void) => {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  };
  getSnapshot = (): DashboardSnapshot => this.#snap;

  /** No side effects in the constructor (React StrictMode); open() loads, dispose() clears every timer. */
  open(): void {
    if (this.#open) return;
    this.#open = true;
    document.addEventListener("visibilitychange", this.#onVisibility);
    window.addEventListener("pagehide", this.#onPageHide);
    void this.#loadAll();
  }

  dispose(): void {
    this.#open = false;
    this.#timers.clearAll();
    document.removeEventListener("visibilitychange", this.#onVisibility);
    window.removeEventListener("pagehide", this.#onPageHide);
  }

  // Timers run only while the dashboard is visible (cost-auditor, 2026-11-09): hidden, they stop; visible
  // again, the rooms are read once and the timers start again.
  #onVisibility = (): void => {
    if (!this.#open) return;
    if (document.hidden) this.#timers.clearAll();
    else {
      this.#autoReloads = 0;
      void this.loadRooms();
      void this.loadOrders(); // a room hour may have ended while hidden: show final delivery shares
    }
  };

  /**
   * Room orders are tentative until their room's hour ends (the $10.00 is split among the orders placed in
   * that hour). Reads the orders again, then sets one timer for the next tentative order's hour end.
   */
  async loadOrders(): Promise<void> {
    const res = await api.orders();
    if (!this.#open) return;
    if (!res.ok) return this.#problem(res.message);
    this.#update({ orders: res.orders });
    this.#scheduleOrdersFinal(res.orders);
  }

  #scheduleOrdersFinal(orders: OrderView[]): void {
    this.#timers.clear("orders-final");
    if (document.hidden) return;
    const now = Date.now();
    const ends = orders.flatMap((o) => (!o.feeFinal && o.delivery.kind === "room" && o.delivery.endsAt > now ? [o.delivery.endsAt] : []));
    if (!ends.length) return;
    // cost-cap: one-shot at the next room hour end (at most ROOM_HOUR_MS away); a reload sets at most one more,
    // only while a tentative order's hour is still ahead; cleared when hidden and in dispose()
    this.#timers.once("orders-final", Math.min(Math.min(...ends) - now + ORDERS_FINAL_GRACE_MS, ROOM_HOUR_MS), () => void this.loadOrders());
  }
  #onPageHide = (): void => this.dispose();

  /** Reloads started by a timer (room ended, room reopened) since the last visit or click; capped. */
  #autoReloads = 0;
  #autoReload(): void {
    if (this.#autoReloads >= MAX_AUTO_RELOADS || document.hidden) return;
    this.#autoReloads += 1;
    void this.loadRooms();
  }

  async enter(key: AnyRoomId): Promise<void> {
    this.#autoReloads = 0;
    this.#update({ busy: true, problem: null, problemField: null, note: null });
    const res = await api.enterRoom(key);
    if (!res.ok) {
      this.#update({ busy: false });
      this.#problem(res.message);
      await this.loadRooms();
      return;
    }
    await this.loadRooms();
    this.#done(`You are in ${res.room.name} until the end of its hour. Choose New order to shop; hold J in the store to talk with your neighbors.`);
  }

  async leave(): Promise<void> {
    this.#autoReloads = 0;
    const name = this.#snap.mine?.name ?? "the room";
    this.#update({ busy: true, problem: null, problemField: null, note: null });
    const res = await api.leaveRoom();
    if (!res.ok) {
      this.#update({ busy: false });
      this.#problem(res.message);
      return;
    }
    await this.loadRooms();
    this.#done(`You left ${name}. Your place there is free for someone else.`);
  }

  async createPublicRoom(areaCode: string): Promise<{ ok: boolean; field: PrivateRoomField; existingRoomId?: AnyRoomId }> {
    this.#autoReloads = 0;
    this.#update({ busy: true, problem: null, problemField: null, note: null });
    const res = await api.createPublicRoom({ areaCode });
    if (!res.ok) {
      const field = res.field ?? null;
      this.#update({ busy: false, problemField: field });
      this.#problem(res.message);
      await this.loadRooms();
      return { ok: false, field, ...(res.existingRoomId ? { existingRoomId: res.existingRoomId } : {}) };
    }
    await this.loadRooms();
    this.#done(`Public room ${res.room.name} started. You are in the room.`);
    return { ok: true, field: null };
  }

  /** Starts a public room for `areaCode`, or joins an already-open room if a neighbor started it moments earlier. */
  async enterOrStartPublicHub(areaCode: string): Promise<void> {
    this.#autoReloads = 0;
    this.#update({ busy: true, problem: null, problemField: null, note: null });
    const res = await api.createPublicRoom({ areaCode });
    if (res.ok) {
      await this.loadRooms();
      this.#done(`Public room ${res.room.name} started. You are in the room.`);
      return;
    }
    if (res.field === "existing" && res.existingRoomId) {
      await this.enter(res.existingRoomId);
      return;
    }
    const field = res.field ?? null;
    this.#update({ busy: false, problemField: field });
    this.#problem(res.message);
    await this.loadRooms();
  }

  async createPrivateRoom(form: {
    name: string;
    areaCode: string;
    invitees: string[];
  }): Promise<{ ok: boolean; field: PrivateRoomField; existingRoomId?: AnyRoomId }> {
    this.#autoReloads = 0;
    this.#update({ busy: true, problem: null, problemField: null, note: null });
    const res = await api.createPrivateRoom(form);
    if (!res.ok) {
      const field = res.field ?? null;
      this.#update({ busy: false, problemField: field });
      this.#problem(res.message);
      return { ok: false, field, ...(res.existingRoomId ? { existingRoomId: res.existingRoomId } : {}) };
    }
    await this.loadRooms();
    this.#done(`Private room ${res.room.name} created. You are in the room.`);
    return { ok: true, field: null };
  }

  async allowUsername(roomId: PrivateRoomId, username: string): Promise<boolean> {
    this.#autoReloads = 0;
    this.#update({ busy: true, problem: null, problemField: null, note: null });
    const res = await api.allowInPrivateRoom(roomId, username);
    if (!res.ok) {
      this.#update({ busy: false });
      this.#problem(res.message);
      return false;
    }
    await this.loadRooms();
    this.#done(`Invited ${res.username}. They can now enter from their dashboard.`);
    return true;
  }

  async suggestHub(
    city: CityId,
    postalCode: string,
    silent = false,
  ): Promise<{ ok: true; closestHubCode: string; hubs: HubOption[]; postalCode: string } | { ok: false; field: PrivateRoomField }> {
    if (!silent) this.#update({ problem: null, problemField: null, note: null });
    const res = await api.suggestHub(city, postalCode);
    if (!res.ok) {
      const field = res.field ?? "postalCode";
      if (!silent) {
        this.#update({ problemField: field });
        this.#problem(res.message);
      }
      return { ok: false, field };
    }
    this.#update({ hubOptions: { ...this.#snap.hubOptions, [city]: res.hubs } });
    if (!silent && res.hubs[0]) {
      this.#done(`Closest supported hub to ${res.postalCode} is ${res.hubs[0].name} (${res.hubs[0].distanceKm.toFixed(1)} kilometers away).`);
    }
    return { ok: true, closestHubCode: res.closestHubCode, hubs: res.hubs, postalCode: res.postalCode };
  }

  async saveAddress(input: {
    city: CityId;
    street: string;
    postalCode: string;
    hubCode?: string;
  }): Promise<{ ok: true; address: DeliveryAddress } | { ok: false; field: PrivateRoomField }> {
    this.#autoReloads = 0;
    this.#update({ busy: true, problem: null, problemField: null, note: null });
    const res = await api.saveAddress(input);
    if (!res.ok) {
      const field = res.field ?? "street";
      this.#update({ busy: false, problemField: field });
      this.#problem(res.message);
      return { ok: false, field };
    }
    this.#update({
      address: res.address,
      hubOptions: { ...this.#snap.hubOptions, [res.address.city]: res.hubs },
    });
    if (res.leftRoomName) await this.loadRooms();
    const leftNote = res.leftRoomName ? ` Left ${res.leftRoomName} because your delivery hub changed.` : "";
    this.#done(
      `Delivery address saved: ${res.address.street}, ${res.address.postalCode}. Delivery and block party hub: ${res.address.hubName}.${leftNote}`,
    );
    return { ok: true, address: res.address };
  }

  async saveAllergies(allergies: Allergen[]): Promise<void> {
    this.#update({ busy: true, problem: null, problemField: null, note: null });
    const res = await api.saveAllergies(allergies);
    if (!res.ok) {
      this.#update({ busy: false });
      this.#problem(res.message);
      return;
    }
    this.#update({ allergies: res.allergies });
    this.#done(res.allergies.length ? `Allergies saved: ${res.allergies.join(", ")}. The store will warn you about these.` : "Saved: no food allergies.");
  }

  async loadRooms(): Promise<void> {
    const res = await api.rooms();
    if (!this.#open) return;
    if (!res.ok) return this.#problem(res.message);
    this.#update({ rooms: res.rooms, mine: res.mine, clock: Date.now() });
    if (!document.hidden) this.#scheduleTimers(res.rooms);
  }

  async #loadAll(): Promise<void> {
    const [orders, profile] = await Promise.all([api.orders(), api.profile(), this.loadRooms()]);
    if (!this.#open) return;
    const savedAddr = profile.ok ? (profile.address ?? null) : null;
    this.#update({
      loaded: true,
      orders: orders.ok ? orders.orders : [],
      allergies: profile.ok ? profile.allergies : null,
      address: savedAddr,
    });
    if (orders.ok) this.#scheduleOrdersFinal(orders.orders);
    if (!orders.ok) this.#problem(orders.message);
    // Greeting once per visit, after the page has loaded (so the live region exists and the h1 was read first).
    // Screen reader only, through the StatusAnnouncer; the Dashboard never speaks with browser speech (A8).
    else this.announcer.say(DASHBOARD_GREETING);
    // Preload hub distances for both sample/saved codes silently so the Step 3 dropdown shows distances immediately.
    const torontoPostal = savedAddr?.city === "toronto" ? savedAddr.postalCode : SAMPLE_DELIVERY_ADDRESSES.toronto.postalCode;
    const sfPostal = savedAddr?.city === "san-francisco" ? savedAddr.postalCode : SAMPLE_DELIVERY_ADDRESSES["san-francisco"].postalCode;
    void this.suggestHub("toronto", torontoPostal, true);
    void this.suggestHub("san-francisco", sfPostal, true);
  }

  #scheduleTimers(rooms: RoomOverviewItem[]): void {
    const now = Date.now();
    this.#timers.clear("clock");
    this.#timers.clear("reopen");
    const fullRooms = rooms.filter((r): r is RoomView => !isInvitedOnlyRoom(r));
    const ends = fullRooms.flatMap((r) => (r.endsAt && r.endsAt > now ? [r.endsAt] : []));
    if (ends.length) this.#tick(Math.max(...ends));
    // Notify when a full or last-call public room finishes its hour so a waiting shopper can start a new one.
    if (this.#snap.mine) return;
    const closed = fullRooms.filter((r) => !r.privateRoom && !r.open && r.reopensAt && r.reopensAt > now);
    if (!closed.length) return;
    const at = Math.min(...closed.map((r) => r.reopensAt ?? Number.MAX_SAFE_INTEGER));
    const names = closed.filter((r) => r.reopensAt === at).map((r) => r.name);
    // cost-cap: one-shot at a room's end time, at most ROOM_HOUR_MS away; cleared in dispose()
    this.#timers.once("reopen", Math.min(at - now, ROOM_HOUR_MS), () => {
      const text = `${names.join(" and ")} ended. You can start a new public room now.`;
      this.#autoReload();
      this.#done(text);
    });
  }

  /** A minute clock that stops at `until` (the latest room end): a capped chain of one-shot timers. */
  #tick(until: number): void {
    const now = Date.now();
    if (now >= until) return;
    // cost-cap: one-shot, at most a minute; the chain stops at the latest room end (until); cleared in dispose()
    this.#timers.once("clock", Math.min(until - now, MINUTE_MS - (now % MINUTE_MS)), () => {
      const at = Date.now();
      this.#update({ clock: at });
      // A room's hour just ended: read the rooms again (that also schedules the next clock).
      if (this.#snap.rooms.some((r) => !isInvitedOnlyRoom(r) && r.endsAt !== null && r.endsAt <= at)) this.#autoReload();
      else this.#tick(until);
    });
  }

  /** Shown and announced via StatusAnnouncer (OS screen reader only — no overlapping speechSynthesis). */
  #done(text: string): void {
    this.#update({ busy: false, note: text });
    this.announcer.say(text);
  }

  #problem(text: string): void {
    this.#update({ problem: text });
    this.announcer.say(text);
  }

  #update(patch: Partial<DashboardSnapshot>): void {
    this.#snap = { ...this.#snap, ...patch };
    for (const fn of this.#listeners) fn();
  }
}
