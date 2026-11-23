// DashboardModel: data and timers for the dashboard page (D92, Addendum A items 2, 4, 17, 18; Phase 3 F1).
// React reads a snapshot (useSyncExternalStore). Two one-shot timers, both capped by a room's end (at most
// 1 hour): the minute clock while any room has a clock, and the reopen notice for a room that is full or in
// last call. No server timer: the reopen time is known when the rooms are read.
import type { Allergen } from "../../shared/catalog";
import type { OrderView } from "../../shared/orders";
import {
  isInvitedOnlyRoom,
  ROOM_HOUR_MS,
  type AnyRoomId,
  type MyRoom,
  type PrivateRoomId,
  type RoomOverviewItem,
  type RoomView,
} from "../../shared/rooms";
import { TimerRegistry } from "../../shared/timers";
import { api, type PrivateRoomField } from "../api";
import { say } from "../speech";
import { Announcer } from "../status/announcer";

const MINUTE_MS = 60_000;
/** Timer-started reloads of the rooms since the last visit or click (each reload may start one more hour of timers). */
const MAX_AUTO_RELOADS = 4;

export type DashboardSnapshot = {
  loaded: boolean;
  rooms: RoomOverviewItem[];
  mine: MyRoom | null;
  orders: OrderView[];
  allergies: Allergen[] | null;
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
    }
  };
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
    this.#done(`Public room ${res.room.name} started. You are in the room.`, true);
    return { ok: true, field: null };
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
    this.#done(`Private room ${res.room.name} created. You are in the room.`, true);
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
    this.#done(`Invited ${res.username}. They can now enter from their dashboard.`, true);
    return true;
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
    this.#update({ loaded: true, orders: orders.ok ? orders.orders : [], allergies: profile.ok ? profile.allergies : null });
    if (!orders.ok) this.#problem(orders.message);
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
      this.#done(text, true);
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

  /** Shown, and read by the screen reader; `speak` also says it aloud (reopen notice, Addendum A item 17). */
  #done(text: string, speak = false): void {
    this.#update({ busy: false, note: text });
    this.announcer.say(text);
    if (speak) void say(text);
  }

  #problem(text: string): void {
    this.#update({ problem: text });
    this.announcer.say(text);
    void say(text);
  }

  #update(patch: Partial<DashboardSnapshot>): void {
    this.#snap = { ...this.#snap, ...patch };
    for (const fn of this.#listeners) fn();
  }
}
