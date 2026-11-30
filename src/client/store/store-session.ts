// StoreSession: drives one store page. Wraps the SDK's VoiceClient (agents/voice/client), the
// push-to-talk controller, the microphone input and the browser caps, and exposes a snapshot for React
// (useSyncExternalStore). One voice call per F press (D32); the call ends after the reply (D33).
//
// Why VoiceClient and not the SDK's useVoiceAgent hook: the hook exposes only the last custom message, and
// this page must handle every one (vm_utterance starts the turn; losing it loses the request).
import { VoiceClient } from "agents/voice/client";
import { couponProducts, searchCatalog, toCatalog, type Allergen, type Catalog, type Product } from "../../shared/catalog";
import type { CartView, ConversationLine, ServerMessage } from "../../shared/protocol";
import type { DeliveryRequest, OrderView, Payment } from "../../shared/orders";
import type { RoomDetail } from "../../shared/rooms";
import { TimerRegistry } from "../../shared/timers";
import { formatDollars } from "../../shared/money";
import { api } from "../api";
import { chooseMic, chosenMic, listMics, onMicsChanged, type MicOption } from "../audio/mic-device";
import { PushToTalkInput } from "../audio/push-to-talk-input";
import { MAX_HOLD_MS, MAX_ROOM_HOLD_MS, PushToTalkController } from "../push-to-talk/push-to-talk";
import type { PttKey } from "../push-to-talk/ptt-machine";
import { watchMicPermission } from "../setup/mic-check";
import { say } from "../speech";
import { RoomController } from "../room/room-controller";
import { Announcer } from "../status/announcer";
import { getTheme, setTheme, type Theme } from "../theme";

// Browser caps (Requirement 13, D33, D47). The server has its own 150 s call cap.
export const AFTER_RELEASE_MS = 15_000; // released, but no reply came back
export const AFTER_REPLY_MS = 20_000; // reply finished and no new F hold
export const MAX_CALL_MS = 120_000; // one call, whatever happens
export const CONNECTION_MAX_MS = 60 * 60 * 1000; // pause after an hour (server enforces it too)
export const IDLE_PAUSE_MS = 30 * 60 * 1000; // no key press or click for 30 minutes (Requirement 15.9)
/** Brief settle time after RealtimeKit meeting.leave() so macOS CoreAudio exits WebRTC mode before cues speak. */
export const AFTER_ROOM_LEAVE_MS = 250;
const IDLE_TEXT = "You were away for 30 minutes, so Virtual Mart paused. Press any key to come back.";
const HOUR_TEXT = "You've been in the store for an hour, so Virtual Mart paused. Press any key to keep shopping.";
const MAX_FAILED_CONNECTS = 5;
const STILL_CONNECTING = "The store is still connecting. Wait a moment and try again.";
const HOLD_STILL_CONNECTING = "The store is still connecting. Wait a moment and hold F again.";
const LOST = "Lost the connection to the store. Hold F to try again.";
/** Problems that are only about the connection: cleared as soon as the store is connected again. */
const CONNECTION_PROBLEMS = new Set([STILL_CONNECTING, HOLD_STILL_CONNECTING, LOST]);
/** J or the blue microphone outside a room (Addendum A item 14). */
export const NO_ROOM_TEXT = "Choose a room first to talk with your neighbors. Rooms are on your dashboard.";
const OTHER_TAB_TEXT = "Virtual Mart opened in another tab with your name, so this tab stopped. Use the other tab, or press any key to shop here instead.";
/** ShopperAgent.onConnect closes an older tab with this code; the page must not reconnect by itself. */
const OTHER_TAB_CLOSE = 4004;
const MINUTE_MS = 60_000;

/** Spoken and shown when the store opens (user, 2026-11-06). */
export const OPENING_MESSAGE = "To speak to the store assistant, press and hold F. Remember to release the F key when you're done speaking. To talk with your friends and neighbors at the block party, press and hold J.";

export type Stage = "connecting" | "offline" | "press-start" | "ready" | "opening" | "recording" | "transcribing" | "deciding" | "speaking" | "room-joining" | "room-talking" | "paused";

export const STAGE_TEXT: Record<Stage, string> = {
  connecting: "Connecting to the store...",
  offline: "Not connected to the store.",
  "press-start": "Connected. Press any key to start shopping.",
  ready: "Ready. Hold F and talk to the store assistant.",
  opening: "Opening your microphone...",
  recording: "Listening: you are talking. Release F when you are done.",
  transcribing: "Turning your words into text...",
  deciding: "The store assistant is thinking...",
  speaking: "The store assistant is speaking.",
  "room-joining": "Joining the block party...",
  "room-talking": "Block party: you are talking and listening. Release J to stop.",
  paused: "Paused. Press any key to come back.",
};

export type { ConversationLine };
export type Tab = "assistant" | "room";
export type Screen = "store" | "checkout";
/** What the Product_Panel shows: a typed search, the store assistant's last answer, or the coupons. */
export type Results = { kind: "all" | "search" | "assistant" | "coupons"; title: string; products: Product[] };
export type StoreSnapshot = {
  stage: Stage;
  connected: boolean;
  started: boolean;
  cart: CartView | null;
  question: string | null;
  products: Product[];
  conversation: ConversationLine[];
  interim: string;
  level: number;
  error: string | null;
  lastModel: string | null;
  tab: Tab;
  /** The mic button that is on, or null (Requirement 3.6). */
  buttonTalk: PttKey | null;
  results: Results;
  allergies: readonly Allergen[];
  couponCount: number;
  screen: Screen;
  /** The shopper's neighborhood room this hour, its members and their orders (Addendum A), or null. */
  myRoom: RoomDetail | null;
  /** The time the room clock was last worked out; updated once a minute while in a room. */
  clock: number;
  /** The order placed on the Checkout screen, shown as its confirmation. */
  placed: OrderView | null;
  placing: boolean;
  /** Back from Checkout: the cart panel moves focus to its Go to checkout button (or heading) once. */
  focusCart: boolean;
  mics: MicOption[];
  selectedMic: string | null;
};

const INITIAL: StoreSnapshot = {
  stage: "connecting",
  connected: false,
  started: false,
  cart: null,
  question: null,
  products: [],
  conversation: [],
  interim: "",
  level: 0,
  error: null,
  lastModel: null,
  tab: "assistant",
  buttonTalk: null,
  results: { kind: "all", title: "All products", products: [] },
  allergies: [],
  couponCount: 0,
  screen: "store",
  myRoom: null,
  clock: 0,
  placed: null,
  placing: false,
  focusCart: false,
  mics: [],
  selectedMic: chosenMic(),
};
const MAX_CONVERSATION_LINES = 40;

export class StoreSession {
  readonly announcer = new Announcer();
  readonly room: RoomController;
  #roomHolding = false;
  #roomHoldSeq = 0;
  /** The latest load of the shopper's room (refreshRoom), so J can wait for it right after the page opens. */
  #roomLoading: Promise<void> = Promise.resolve();
  #roomSeq = 0;
  /** The first vm_state has arrived, so a later change of the allergy list can be announced. */
  #allergiesKnown = false;
  /** Connection attempts that closed before opening; the SDK retries by itself, we stop it at the cap. */
  #failedConnects = 0;
  #snap: StoreSnapshot = INITIAL;
  readonly #listeners = new Set<() => void>();
  readonly #timers = new TimerRegistry();
  readonly #input = new PushToTalkInput();
  readonly #client: VoiceClient;
  readonly #mode: "hold" | "flux";
  readonly #onMicLost: () => void;
  #keys: PushToTalkController | null = null;
  #connectedAt = 0;
  #inCall = false;
  #holding = false;
  #open = false;
  /** Disconnected because of the idle or hour limit; the next key press or click reconnects. */
  #paused = false;
  #catalog: Catalog | null = null;
  /** The click that came with a first key press or click (which only opened the store) is ignored. */
  #ignoreClicksUntil = 0;
  #unwatchMics: (() => void) | null = null;
  #unwatchPerm: (() => void) | null = null;
  #pendingMicFallback: string | null = null;
  #pendingRoomDisableCue: string | null = null;

  /** No side effects here (React may construct twice); open() connects and starts listening. */
  constructor(username: string, mode: "hold" | "flux", onMicLost: () => void) {
    this.#mode = mode;
    this.#onMicLost = onMicLost;
    this.#input.onFallbackNotice = (m) => {
      this.#pendingMicFallback = m;
      this.#update({ selectedMic: chosenMic(), error: m });
    };
    this.room = new RoomController(username, {
      onLeftByCap: (m) => {
        this.#problem(m);
        void this.refreshRoom();
      },
      onProblem: (m) => {
        this.#update({ selectedMic: chosenMic() });
        this.#problem(m);
      },
      onOwnLine: (text) => {
        if (this.#client.connected) this.#client.sendJSON({ type: "room_line", text });
      },
      onRoomChanged: () => void this.refreshRoom(),
      onAfterReleaseLeave: () => {
        if (!this.#open || this.#roomHolding) return;
        // cost-cap: AFTER_ROOM_LEAVE_MS (250 ms), one-shot; lets macOS CoreAudio finish leaving WebRTC mode
        // after meeting.leave() so VoiceOver ("Block party off.") and speechSynthesis ("block party disabled")
        // both play reliably. Cleared in #onRoomHold, #pause, #onVisibility and dispose.
        this.#timers.once("room-disable-cue", AFTER_ROOM_LEAVE_MS, () => {
          if (!this.#open || this.#roomHolding) return;
          const cue = this.#pendingRoomDisableCue;
          this.#pendingRoomDisableCue = null;
          this.announcer.say("Block party off.");
          if (cue) void say(cue);
        });
      },
    });
    // End of speech comes from the F release; the long silence timeout stops a pause mid-hold ending it.
    this.#client = new VoiceClient({ agent: "ShopperAgent", name: username, audioInput: this.#input, silenceDurationMs: 30_000 });
    this.#wire();
  }

  subscribe = (fn: () => void): (() => void) => {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  };
  getSnapshot = (): StoreSnapshot => this.#snap;

  open(): void {
    if (this.#open) return;
    this.#open = true;
    this.#keys = new PushToTalkController({
      onActivate: (key) => this.#onKeyHold(key),
      onRelease: (key, reason) => this.#onRelease(key, reason),
      onEnter: () => void this.start(),
      // After a reload Chrome blocks speech until one gesture: the first key or click opens the store and
      // plays the opening message (user, 2026-11-06).
      // While paused, the first key or click only reconnects (it does not start a request).
      needsFirstInput: () => this.#paused || (!this.#snap.started && this.#snap.connected),
      onFirstInput: () => {
        this.#ignoreClicksUntil = performance.now() + 800;
        if (this.#paused) this.#resume();
        else void this.start();
      },
      onActivity: () => this.#touch(),
    });
    document.addEventListener("visibilitychange", this.#onVisibility);
    window.addEventListener("pagehide", this.#onPageHide);
    void this.#refreshMics();
    this.#unwatchMics?.();
    this.#unwatchMics = onMicsChanged(() => void this.#refreshMics());
    this.#unwatchPerm?.();
    this.#unwatchPerm = watchMicPermission((state) => {
      if (!this.#open || state === "granted") return;
      this.#endCall();
      this.#roomHolding = false;
      this.#roomHoldSeq += 1;
      void this.room.leave();
      this.#onMicLost();
    });
    this.#connect();
    void this.#loadCatalog();
    void this.refreshRoom();
  }

  /** Ends any call and stops listening. open() may run again afterwards (React StrictMode does this). */
  dispose(): void {
    if (!this.#open) return;
    this.#open = false;
    this.#unwatchMics?.();
    this.#unwatchMics = null;
    this.#unwatchPerm?.();
    this.#unwatchPerm = null;
    this.#endCall();
    this.#roomHolding = false;
    this.#roomHoldSeq += 1;
    this.#pendingRoomDisableCue = null;
    void this.room.leave(); // Requirement 14.4: leave the block party when the page closes
    this.#keys?.dispose();
    this.#keys = null;
    this.#timers.clearAll();
    document.removeEventListener("visibilitychange", this.#onVisibility);
    window.removeEventListener("pagehide", this.#onPageHide);
    this.#client.disconnect();
    this.#update({ connected: false, started: false });
  }

  /** Enter or the Start button: Chrome needs one gesture on the page before it plays audio. */
  async start(): Promise<void> {
    if (this.#snap.started || !this.#snap.connected) return;
    this.#update({ started: true });
    this.#setStage("ready");
    const outcome = await say(`Welcome to Virtual Mart. ${OPENING_MESSAGE}`);
    if (outcome === "blocked") {
      // Chrome refused speech (no click or key press on this page yet): show Start shopping again, and the
      // next key press or click retries the opening message.
      this.#update({ started: false });
      this.#setStage("press-start");
    }
  }

  selectMic(deviceId: string | null): void {
    if (this.#holding || this.#roomHolding || this.#snap.buttonTalk !== null) return;
    chooseMic(deviceId);
    // Close any keep-warm call between turns so the next F hold opens the newly chosen microphone.
    if (this.#inCall && this.#snap.stage === "ready") this.#endCall();
    this.#update({ selectedMic: chosenMic() });
  }

  syncTheme(theme: Theme): void {
    if (this.#client.connected) {
      this.#client.sendJSON({ type: "ptt_mode", mode: this.#mode, theme });
    }
  }

  async #refreshMics(): Promise<void> {
    const mics = await listMics();
    if (!this.#open) return;
    this.#update({ mics, selectedMic: chosenMic() });
  }

  // ---- Phase 2: tabs, mic buttons, search, cart buttons -----------------------------------------
  /** Switching tabs turns off the channel that was on, as if released (Requirement 3.8, PRD01 D86). */
  selectTab(tab: Tab): void {
    if (tab === this.#snap.tab) return;
    this.#stopChannel(tab === "room" ? "F" : "J");
    this.#update({ tab });
    if (tab === "room") void this.refreshRoom();
  }

  /** Mic buttons: the first press starts talking, the second stops and sends (Requirement 3.6, 3.7). */
  toggleTalk(key: PttKey): void {
    if (performance.now() < this.#ignoreClicksUntil) return;
    if (!this.#snap.started) {
      void this.start();
      return;
    }
    if (this.#snap.buttonTalk === key) {
      this.#stopChannel(key);
      return;
    }
    this.#stopChannel(key === "F" ? "J" : "F");
    this.#update({ tab: key === "F" ? "assistant" : "room", buttonTalk: key });
    // cost-cap: MAX_HOLD_MS (F) or MAX_ROOM_HOLD_MS (J), one-shot; cleared when the channel stops
    this.#timers.once("button-cap", key === "J" ? MAX_ROOM_HOLD_MS : MAX_HOLD_MS, () => this.#stopChannel(key, "cap"));
    void this.#onHold(key);
    if (key === "F" ? !this.#holding : !this.#roomHolding) this.#clearButton(); // refused (not connected, paused)
  }

  /** Typed search (Requirement 4.8): the same catalog search in code as the store assistant, no model call. */
  search(query: string): void {
    const q = query.trim();
    const catalog = this.#catalog;
    if (!catalog) {
      this.announcer.say("The store shelves are still loading. Try again in a moment.");
      return;
    }
    if (!q) {
      this.#update({ results: { kind: "all", title: "All products", products: [...catalog.values()] } });
      this.announcer.say(`Showing all ${catalog.size} products.`);
      return;
    }
    const found = searchCatalog(catalog, q);
    this.#update({ results: { kind: "search", title: `Results for "${q}"`, products: found } });
    this.announcer.say(found.length ? `${found.length} product${found.length === 1 ? "" : "s"} found for ${q}.` : `No products found for ${q}.`);
  }

  showCoupons(): void {
    const deals = this.#catalog ? couponProducts(this.#catalog) : [];
    this.#update({ results: { kind: "coupons", title: "Coupons today", products: deals } });
    this.announcer.say(`${deals.length} products have a coupon today.`);
  }

  /** Cart buttons change the cart at once; the server answers with one status line (Requirement 7.3). */
  setQuantity(productId: string, quantity: number): void {
    if (!this.#client.connected) {
      this.#problem(STILL_CONNECTING);
      return;
    }
    this.#client.sendJSON({ type: "cart_set", productId, quantity: Math.max(0, Math.min(20, quantity)) });
  }

  addOne(productId: string): void {
    const now = this.#snap.cart?.lines.find((l) => l.productId === productId)?.quantity ?? 0;
    if (now >= 20) {
      this.announcer.say("That's the most you can have of one product: 20.");
      return;
    }
    this.setQuantity(productId, now + 1);
  }

  readCartAloud(): void {
    if (this.#holding || this.#roomHolding) return;
    const cart = this.#snap.cart;
    if (!cart || cart.lines.length === 0) {
      void say("Your cart is empty.");
      return;
    }
    const lines = cart.lines.map((l) => `${l.quantity} ${l.shortName}`).join(", ");
    const saved = cart.savingsCents > 0 ? ` Coupons save you ${formatDollars(cart.savingsCents)}.` : "";
    void say(`You have ${lines}.${saved} ${cart.statusLine}`);
  }

  // ---- Checkout and orders (Requirement 8, 9) ------------------------------------------------------
  openCheckout(): void {
    this.#update({ screen: "checkout", placed: null, error: null });
    void this.refreshRoom(); // the delivery choice shows the room share as it is now
  }

  backToStore(): void {
    // The Checkout screen and its button are gone, so focus goes to the cart (a11y-reviewer, 2026-11-09).
    this.#update({ screen: "store", placed: null, focusCart: true });
  }

  /** The cart panel has taken focus after Back to the store. */
  cartFocused(): void {
    if (this.#snap.focusCart) this.#update({ focusCart: false });
  }

  placeOrder(delivery: DeliveryRequest, payment: Payment): void {
    if (!this.#client.connected) {
      this.#problem(STILL_CONNECTING);
      return;
    }
    this.#update({ placing: true, error: null });
    this.#client.sendJSON({ type: "place_order", delivery, payment });
  }

  // ---- Neighborhood room (Addendum A) --------------------------------------------------------------
  /**
   * Loads the shopper's room, its members and orders, and the room log (merged into the Block party log).
   * Sets two one-shot timers while in a room: the minute clock and the end of the hour. Nothing runs
   * outside a room's hour, and both end at the room's end (at most 1 hour).
   */
  refreshRoom(): Promise<void> {
    const loading = this.#loadRoom();
    this.#roomLoading = loading;
    return loading;
  }

  async #loadRoom(): Promise<void> {
    if (!this.#open) return;
    const seq = ++this.#roomSeq;
    const res = await api.myRoom();
    // An older answer that arrives after a newer one is dropped.
    if (!res.ok || !this.#open || seq !== this.#roomSeq) return;
    const before = this.#snap.myRoom;
    // A room that has ended by this computer's clock counts as ended (a clock a little ahead of the server's).
    const detail = res.detail && res.detail.room.endsAt > Date.now() ? res.detail : null;
    // The hour ended while this page was hidden or paused: say so now.
    if (before && !detail && before.room.endsAt <= Date.now()) return this.#roomEnded(before.room.name, before.room.checkedOut);
    if (before?.room.hourId !== detail?.room.hourId) this.room.clearLog();
    this.#update({ myRoom: detail, clock: Date.now() });
    if (detail) this.room.loadLog(detail.log);
    this.#timers.clear("room-clock");
    this.#timers.clear("room-end");
    if (!detail) return;
    this.#scheduleClock(detail.room.endsAt);
    const room = detail.room;
    // cost-cap: one-shot at the room's end (at most 1 hour away); replaced on each refresh, cleared on pause and dispose
    this.#timers.once("room-end", Math.max(0, room.endsAt - Date.now()), () => this.#roomEnded(room.name, room.checkedOut));
  }

  /** One tick a minute until the room's end: a capped chain, never past endsAt. */
  #scheduleClock(endsAt: number): void {
    const now = Date.now();
    if (now >= endsAt) return;
    const next = Math.min(endsAt - now, MINUTE_MS - (now % MINUTE_MS));
    // cost-cap: one-shot, at most a minute; the chain stops at the room's end (endsAt); cleared in refreshRoom, pause and dispose
    this.#timers.once("room-clock", next, () => {
      this.#update({ clock: Date.now() });
      this.#scheduleClock(endsAt);
    });
  }

  #roomEnded(name: string, checkedOut: boolean): void {
    const text = checkedOut
      ? `The hour in ${name} has ended: your order went to the store with your neighbors' orders. To share another delivery, choose a room on your dashboard.`
      : `The hour in ${name} has ended, so you left the room. Your cart is saved. To share a delivery, choose a room on your dashboard.`;
    if (this.room.isIn) void this.room.leave();
    this.#timers.clear("room-clock");
    this.room.clearLog();
    this.#update({ myRoom: null, clock: Date.now() });
    this.#problem(text);
  }

  /** Allergens and other facts for checkout lines (cart lines carry only names and prices). */
  product(id: string): Product | undefined {
    return this.#catalog?.get(id);
  }

  async #loadCatalog(): Promise<void> {
    const res = await api.catalog();
    if (!res.ok || !this.#open) return;
    this.#catalog = toCatalog(res.products);
    if (this.#snap.results.kind === "all") this.#update({ results: { kind: "all", title: "All products", products: res.products } });
    this.#update({ couponCount: couponProducts(this.#catalog).length });
  }

  /** A key press takes over: it ends a mic button left on, and shows its own tab. */
  #onKeyHold(key: PttKey): void {
    const button = this.#snap.buttonTalk;
    if (button === key) {
      this.#clearButton(); // the key release now ends this channel
      return;
    }
    if (button) this.#stopChannel(button);
    this.#update({ tab: key === "F" ? "assistant" : "room" });
    void this.#onHold(key);
  }

  /** Ends one channel as if its key were released, whether a key or a mic button turned it on. */
  #stopChannel(key: PttKey, reason = "release"): void {
    if (this.#snap.buttonTalk === key) {
      this.#clearButton();
      this.#onRelease(key, reason);
      return;
    }
    if (this.#keys?.activeKey === key) this.#keys.cancel("blur");
  }

  #clearButton(): void {
    this.#timers.clear("button-cap");
    if (this.#snap.buttonTalk) this.#update({ buttonTalk: null });
  }

  // ---- F hold -------------------------------------------------------------------------------------
  async #onHold(key: PttKey): Promise<void> {
    if (key === "J") return this.#onRoomHold();
    if (!this.#snap.started) {
      void say("Choose Start shopping first.");
      return;
    }
    if (!this.#client.connected) {
      this.#problem(HOLD_STILL_CONNECTING); // 11.6: no call opened
      return;
    }
    if (Date.now() - this.#connectedAt > CONNECTION_MAX_MS) {
      this.#pause(HOUR_TEXT);
      return;
    }
    this.#holding = true;
    this.announcer.say("Store assistant on.");
    this.announcer.beginQuiet();
    // Holding F while the assistant speaks stops the reply (D50): end that call; a new one opens below.
    if (this.#client.status === "speaking") this.#endCall();
    this.#timers.clear("after-release");
    this.#timers.clear("after-reply");
    this.#update({ error: null, interim: "" });
    this.#setStage("opening");
    this.#pendingMicFallback = null;
    // The cue hides the call startup; the microphone opens only after the cue has finished (D23).
    const [ok] = await Promise.all([this.#ensureCall(), say("store assistant enabled")]);
    const fallback = this.#pendingMicFallback;
    this.#pendingMicFallback = null;
    if (fallback) {
      await say(fallback);
    }
    if (!ok || !this.#holding) {
      this.#afterHoldEnded();
      return;
    }
    this.#input.talking = true;
    if (this.#mode === "hold") this.#client.sendJSON({ type: "ptt_down" });
    this.#setStage("recording");
  }

  // ---- J hold: block party (Requirement 10.4-10.6, D39) ------------------------------------------------
  async #onRoomHold(): Promise<void> {
    if (!this.#snap.started) {
      void say("Choose Start shopping first.");
      return;
    }
    this.#roomHolding = true; // set first: a mic button press checks it right after this call starts
    const seq = ++this.#roomHoldSeq;
    const activeHold = () => this.#open && this.#roomHolding && seq === this.#roomHoldSeq;
    // Each room has its own block party; outside a room there is nobody to talk to (Addendum A item 14).
    if (!this.room.isIn && !this.#snap.myRoom) {
      await this.#roomLoading; // J pressed while the page was still loading the room
      if (!this.#snap.myRoom) {
        if (seq === this.#roomHoldSeq) {
          this.#roomHolding = false;
          this.#clearButton();
          this.#problem(NO_ROOM_TEXT);
          void this.refreshRoom(); // in case a room was entered on the dashboard since the last check
        }
        return;
      }
      if (!activeHold()) return; // released while the room loaded
    }
    this.#timers.clear("room-disable-cue");
    this.#pendingRoomDisableCue = null;
    this.room.cancelPendingLeave();
    this.announcer.say("Block party on.");
    this.announcer.beginQuiet();
    // No block party while the store assistant speaks (10.6): holding J stops the reply.
    if (this.#client.status === "speaking") this.#endCall();
    this.#update({ error: null });
    if (!this.room.isIn) {
      this.#setStage("room-joining");
      const joined = await this.room.join();
      if (!joined) {
        if (seq === this.#roomHoldSeq) {
          const stillHolding = this.#roomHolding;
          this.#roomHolding = false;
          if (this.#snap.buttonTalk === "J") this.#clearButton();
          if (stillHolding) {
            if (this.#snap.stage === "room-joining" || this.#snap.stage === "room-talking") this.#update({ stage: "ready" });
            this.announcer.endQuiet(null);
          }
        }
        return;
      }
      if (!activeHold()) {
        if (!this.#roomHolding) void this.room.leave();
        return;
      }
    }
    // The microphone and the room's sound turn on only after the cue has finished (10.4).
    await say("block party enabled");
    if (!activeHold()) {
      if (!this.#roomHolding) void this.room.leave();
      return;
    }
    this.room.hold();
    this.#setStage("room-talking");
  }

  #onRoomRelease(reason: string): void {
    if (this.#snap.buttonTalk === "J") this.#clearButton();
    if (!this.#roomHolding) return;
    this.#roomHolding = false;
    this.#roomHoldSeq += 1;
    const cue = reason === "cap" ? "block party disabled. That's 10 minutes of talking. Hold J again to keep talking." : "block party disabled";
    if (this.room.getSnapshot().talking) {
      // Option 2B: mute immediately and leave RealtimeKit after ROOM_AFTER_RELEASE_MS (2 s), then announce
      // "Block party off." (VoiceOver) and speak "block party disabled" once WebRTC has released CoreAudio.
      this.#pendingRoomDisableCue = cue;
      this.room.release();
      if (this.#snap.stage === "room-joining" || this.#snap.stage === "room-talking") this.#update({ stage: "ready" });
      this.announcer.clearQuiet();
      return;
    }
    // Released before WebRTC mic opened (during join or "block party enabled"): cancel and announce right away.
    this.#pendingRoomDisableCue = null;
    if (this.room.getSnapshot().status === "joining" || this.room.isIn) void this.room.leave();
    if (this.#snap.stage === "room-joining" || this.#snap.stage === "room-talking") this.#update({ stage: "ready" });
    this.announcer.clearQuiet();
    this.announcer.say("Block party off.");
    void say(cue);
  }

  #onRelease(key: PttKey, reason: string): void {
    if (key === "J") return this.#onRoomRelease(reason);
    if (key !== "F" || !this.#holding) return;
    this.#holding = false;
    this.#input.talking = false; // silence keeps flowing, so speech-to-text stays connected
    // Spoken like "store assistant enabled" at the press; the microphone is already off (user, 2026-11-09).
    void say(reason === "cap" ? "store assistant disabled. That's the limit for one request." : "store assistant disabled");
    if (!this.#inCall || this.#snap.stage === "opening") {
      this.#afterHoldEnded();
      return;
    }
    if (this.#mode === "hold") this.#client.sendJSON({ type: "ptt_up" });
    this.#setStage("transcribing");
    this.announcer.endQuiet(null);
    this.announcer.say("Store assistant off. Turning your words into text.");
    this.#timers.once("after-release", AFTER_RELEASE_MS, () => {
      this.#endCall();
      this.#problem("I didn't get an answer in time. Hold F and try again.");
    });
  }

  #afterHoldEnded(): void {
    if (this.#snap.stage === "opening" || this.#snap.stage === "recording") this.#update({ stage: "ready" });
    this.announcer.endQuiet(null);
    this.announcer.say("Store assistant off.");
  }

  async #ensureCall(): Promise<boolean> {
    if (this.#inCall) return true;
    this.#inCall = true;
    // startCall() returns silently when not connected (spike 02b), so check before and after.
    await this.#client.startCall();
    if (!this.#client.connected || this.#client.error) {
      this.#inCall = false;
      this.#problem(this.#client.error ? `${this.#client.error}. Hold F to try again.` : LOST);
      this.#setStage(this.#client.connected ? "ready" : "offline");
      return false;
    }
    this.#timers.once("call-cap", MAX_CALL_MS, () => this.#endCall());
    return true;
  }

  #endCall(): void {
    this.#timers.clear("call-cap");
    this.#timers.clear("after-release");
    this.#timers.clear("after-reply");
    this.#input.talking = false;
    if (this.#snap.buttonTalk === "F") this.#clearButton();
    if (this.#holding) {
      this.#holding = false;
      this.#keys?.cancel("cap");
    }
    if (!this.#inCall) return;
    this.#inCall = false;
    this.#client.endCall();
    if (this.#snap.started && this.#snap.connected) this.#setStage("ready");
  }

  // ---- Page lifecycle (Requirement 13.5: close when hidden or asleep) ------------------------------
  /** Asks the server first (tab limits, Requirement 1.6), so a refusal is explained instead of retried. */
  #connect(): void {
    this.#setStage("connecting");
    void api.storeAdmit().then((admit) => {
      if (!this.#open) return;
      if (!admit.ok) {
        this.#setStage("offline");
        this.#problem(admit.message);
        return;
      }
      this.#connectedAt = Date.now();
      this.#failedConnects = 0;
      this.#client.connect();
      return;
    });
  }

  // ---- Idle pause (Requirement 15.9, D62): the server closes idle tabs too, a minute later ------------
  /** Any key press or click: restart the 30-minute idle timer. */
  #touch(): void {
    if (!this.#open || this.#paused) return;
    // cost-cap: IDLE_PAUSE_MS, one-shot; replaced on every key press, cleared in dispose()
    this.#timers.once("idle", IDLE_PAUSE_MS, () => this.#pause(IDLE_TEXT));
  }

  #pause(text: string): void {
    if (!this.#open || this.#paused) return;
    this.#paused = true;
    this.#timers.clear("idle");
    this.#roomSeq += 1; // a room load still in flight must not start the room timers again
    this.#timers.clear("room-clock"); // set again by refreshRoom() when the page reconnects
    this.#timers.clear("room-end");
    this.#timers.clear("room-disable-cue");
    this.#pendingRoomDisableCue = null;
    this.#endCall();
    this.#clearButton();
    this.#roomHolding = false;
    this.#roomHoldSeq += 1;
    void this.room.leave();
    this.#client.disconnect(); // no automatic reconnect while paused
    this.#update({ connected: false });
    this.#setStage("paused");
    this.#problem(text);
  }

  #resume(): void {
    if (!this.#paused) return;
    this.#paused = false;
    this.#update({ error: null });
    this.#connect();
  }

  #onVisibility = (): void => {
    if (this.#paused) return; // already disconnected; the next key press or click reconnects
    if (document.hidden) {
      this.#endCall();
      this.#clearButton();
      this.#roomHolding = false;
      this.#roomHoldSeq += 1;
      void this.room.leave(); // no one listens in a hidden tab; rejoin with J (cost, D37)
      this.#roomSeq += 1; // a room load still in flight must not start the room timers again
      this.#timers.clear("room-clock"); // set again by refreshRoom() on reconnect
      this.#timers.clear("room-end");
      this.#timers.clear("room-disable-cue");
      this.#pendingRoomDisableCue = null;
      this.#client.disconnect();
      this.#update({ connected: false });
      this.#setStage("offline");
    } else if (this.#open) {
      this.#connect();
    }
  };
  #onPageHide = (): void => this.dispose();

  // ---- SDK events ---------------------------------------------------------------------------------
  #wire(): void {
    const c = this.#client;
    c.addEventListener("connectiondiagnostic", (d) => {
      // Replaced by a newer tab with this username: stop here, also if the message before the close was lost.
      if (d.type === "close" && d.code === OTHER_TAB_CLOSE) return this.#pause(OTHER_TAB_TEXT);
      if (d.type !== "close" || this.#snap.connected) return;
      this.#failedConnects += 1;
      if (this.#failedConnects < MAX_FAILED_CONNECTS) return;
      // cost: no endless reconnects (D37); the shopper reloads when ready
      c.disconnect();
      this.#setStage("offline");
      this.#problem("Can't connect to the store right now. Please reload the page in a minute.");
    });
    c.addEventListener("connectionchange", (connected) => {
      this.#update({ connected });
      if (connected) {
        this.#failedConnects = 0;
        if (this.#snap.error && CONNECTION_PROBLEMS.has(this.#snap.error)) this.#update({ error: null });
      }
      if (!connected) {
        this.#inCall = false;
        this.#setStage(document.hidden ? "offline" : "connecting");
        return;
      }
      c.sendJSON({ type: "ptt_mode", mode: this.#mode, theme: getTheme() });
      this.#touch();
      void this.refreshRoom();
      this.#setStage(this.#snap.started ? "ready" : "press-start");
      // Coming from setup, the shopper has already pressed a button on this page, so Chrome lets us speak:
      // open the store and say the opening message right away. Only on a fresh reload (no key press or
      // click yet) does the Start button stay, because Chrome blocks speech until one gesture.
      if (!this.#snap.started && navigator.userActivation.hasBeenActive) void this.start();
    });
    c.addEventListener("statuschange", (status) => {
      if (status === "speaking") {
        this.announcer.beginQuiet();
        this.#setStage("speaking");
        return;
      }
      if (this.#snap.stage === "speaking") {
        // Reply audio finished: one status line with the kept stage and the cart (12.6).
        this.announcer.endQuiet(this.#snap.cart?.statusLine ?? null);
        this.#timers.once("after-reply", AFTER_REPLY_MS, () => this.#endCall());
      }
      if (status === "thinking") this.#setStage("deciding");
      if (status === "idle") {
        this.#inCall = false;
        if (!this.#holding && this.#snap.started && this.#snap.connected) this.#setStage("ready");
      }
    });
    c.addEventListener("interimtranscript", (t) => this.#update({ interim: t ?? "" }));
    c.addEventListener("audiolevelchange", (level) => this.#update({ level: this.#input.talking ? Math.min(1, level * 4) : 0 }));
    c.addEventListener("error", (err) => {
      if (!err) return;
      this.#inCall = false;
      this.#problem(`${err}. Hold F to try again.`);
      if (/NotAllowed|Permission|getUserMedia|microphone/i.test(err)) this.#onMicLost();
    });
    c.addEventListener("custommessage", (raw) => this.#onServerMessage(raw));
  }

  #onServerMessage(raw: unknown): void {
    const msg = (typeof raw === "string" ? JSON.parse(raw) : raw) as ServerMessage;
    switch (msg.type) {
      case "vm_utterance":
        if (msg.text) {
          this.#setStage("deciding");
          this.#client.sendText(msg.text);
        } else {
          this.#endCall();
          this.#problem("I didn't catch that. Hold F and try again.");
        }
        return;
      case "vm_state": {
        const next = msg.allergies ?? [];
        const before = this.#snap.allergies;
        // Changed after the first state (on the dashboard in another tab, or by voice): the product warnings
        // on screen use the new list at once; the screen reader hears it once.
        const changed = this.#allergiesKnown && (next.length !== before.length || next.some((a) => !before.includes(a)));
        this.#allergiesKnown = true;
        this.#update({
          cart: msg.cart,
          question: msg.question,
          allergies: next,
          ...(msg.conversation !== undefined ? { conversation: msg.conversation } : {}),
        });
        if (changed) this.announcer.say(next.length ? `Allergies updated: ${next.join(", ")}. Product warnings now use this list.` : "Allergies updated: none. Product warnings now use this list.");
        return;
      }
      case "vm_status":
        this.announcer.say(msg.text);
        return;
      case "vm_theme":
        setTheme(msg.theme);
        this.announcer.say(msg.theme === "light" ? "Light mode on" : "Dark mode on");
        return;
      case "vm_order":
        // The Checkout screen shows its own confirmation; a voice order is confirmed by the store assistant.
        this.#update({ placing: false, placed: this.#snap.screen === "checkout" ? msg.order : this.#snap.placed });
        if (msg.order.delivery.kind === "room") void this.refreshRoom();
        // A voice order is already spoken by the store assistant; a checkout click gets its own spoken line.
        if (this.#snap.screen === "checkout") {
          this.announcer.say(msg.spoken);
          void say(msg.spoken);
        }
        if (msg.notice) void this.room.notify(msg.notice);
        return;
      case "vm_turn": {
        this.#timers.clear("after-release");
        // Normal turns already updated `conversation` in the preceding `vm_state` (including clearing it to []
        // after an order is placed). Only append locally for the models-failed apology, which sends `vm_turn` alone.
        const conversation: ConversationLine[] =
          msg.model === "none (both models failed)"
            ? [...this.#snap.conversation, { role: "shopper" as const, text: msg.heard }, { role: "assistant" as const, text: msg.reply }].slice(-MAX_CONVERSATION_LINES)
            : this.#snap.conversation;
        const results: Results = msg.shown.length ? { kind: "assistant", title: "Found by the store assistant", products: msg.shown } : this.#snap.results;
        this.#update({ conversation, products: msg.shown.length ? msg.shown : this.#snap.products, results, lastModel: msg.model, interim: "" });
        return;
      }
      case "vm_refused":
        // Closed by the server's idle or hour check: pause, so the page does not reconnect by itself.
        // Replaced by a newer tab with this username (Addendum A item 16): the same pause, no reconnect.
        if (msg.reason === "idle" || msg.reason === "connection_expired" || msg.reason === "other_tab") return this.#pause(msg.message);
        if (msg.reason === "order_refused") {
          this.#update({ placing: false });
          this.#problem(msg.message);
          void this.refreshRoom();
          return;
        }
        this.#endCall();
        this.#problem(msg.message);
        return;
      default:
        return; // SDK messages (for example state sync) are not ours
    }
  }

  /** Shows, speaks and announces a problem with a next step (Requirement 11.5). */
  #problem(text: string): void {
    this.#update({ error: text });
    void say(text);
  }

  #setStage(stage: Stage): void {
    if (this.#snap.stage === stage) return;
    this.#update({ stage });
    this.announcer.stage(STAGE_TEXT[stage]);
  }

  #update(patch: Partial<StoreSnapshot>): void {
    const newError = patch.error && patch.error !== this.#snap.error ? patch.error : null;
    this.#snap = { ...this.#snap, ...patch };
    if (newError) this.announcer.say(newError); // errors reach the screen reader too (11.5)
    for (const fn of this.#listeners) fn();
  }
}
