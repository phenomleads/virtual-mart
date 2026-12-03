// ShopperAgent: one per username (D45). The store assistant voice pipeline (speech-to-text -> model ->
// text-to-speech, agents/voice) plus this shopper's cart, allergies and conversation in its own SQLite.
// Cost rules (D37): the only timers run while a call is open (the call already keeps the object awake)
// and are all cleared when the call ends. Idle sockets hibernate. Idle and old connections are closed by
// two one-shot alarms set when a tab connects (D62); an alarm wakes the object once and never reschedules.
import { Agent, type Connection, type ConnectionContext } from "agents";
import { withVoice, WorkersAIFluxSTT, WorkersAITTS, type VoiceTurnContext } from "agents/voice";
import { applyCartChange, cartItemCount } from "../shared/cart";
import { formatDollars } from "../shared/money";
import { cartTotals, hstCents, unitPriceCents } from "../shared/pricing";
import { DELIVERY_FEE_CENTS, DELIVERY_TIME_TEXT, cityTime, isOrderRequest, torontoDay, totalWithDelivery, MAX_ORDERS_KEPT, orderTotals, ORDER_RETENTION_MS, type DeliveryRequest, type Order, type OrderView, type Payment } from "../shared/orders";
import { ALLERGENS, normalizeAllergens, type Allergen, type Catalog, type Product } from "../shared/catalog";
import { ADDRESS_REQUIRED_FOR_ORDER_REFUSAL, cityInfo, ROOM_HOUR_MS, type AnyRoomId, type DeliveryAddress } from "../shared/rooms";
import {
  ALLERGY_QUESTION,
  allergyTalk,
  cartStatusLine,
  isBareYes,
  isNewRequest,
  questionFor,
  resolveAnswer,
  resolveBareYes,
  sameAllergies,
  savedAllergiesLine,
  themeTalk,
  type Pending,
  type ShopperState,
} from "../shared/conversation";
import { ClientMessage, type CartView, type ConversationLine, type ServerMessage } from "../shared/protocol";
import { rewriteForSpeech } from "../shared/speech-rewriter";
import { TimerRegistry } from "../shared/timers";
import { classifyAllergyChange, classifyAnswer } from "./assistant/classify";
import { withInterim } from "./assistant/interim";
import { CLASSIFY_TIMEOUT_MS, ModelsUnavailableError, TURN_TIMEOUT_MS, withFallback } from "./assistant/models";
import { modelTurn, type History } from "./assistant/turn";
import { loadCatalog } from "./catalog-repo";
import { joinToken, kick, roomConfig } from "./realtime";

export const SERVER_CALL_CAP_MS = 150_000; // a little above the browser's 120 s cap (D33)
export const CONNECTION_CAP_MS = 60 * 60 * 1000; // 1 hour per connection (Requirement 15)
export const RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // cart, allergies, conversation kept 30 days (Q15)
export const MAX_TURNS_PER_HOUR = 300; // Requirement 1.6
export const IDLE_DISCONNECT_MS = 30 * 60 * 1000; // Requirement 15.9: no F, J or other use for 30 minutes
// One minute after the browser's own 30-minute and 1-hour timers, so a working page always acts first.
export const IDLE_CHECK_S = 31 * 60;
export const HOUR_CHECK_S = 61 * 60;
const RELEASE_GRACE_MS = 1500; // after F release, wait this long for the last words from speech-to-text
const AFTER_LAST_PART_MS = 300; // after a final transcript arrives post-release, flush this soon
const HOUR_MS = 60 * 60 * 1000;
const ORDER_FAILED_REFUSAL = "Your order could not be placed. Nothing was charged and your cart is unchanged. Please try again in a minute.";
const APOLOGY = "Sorry, I'm having trouble right now. Your cart is unchanged. Please hold F and try again in a moment.";
const IDLE_MESSAGE = "You were away for 30 minutes, so Virtual Mart paused. Press any key to come back.";
const HOUR_MESSAGE = "You've been in the store for an hour, so Virtual Mart paused. Press any key to keep shopping.";
const TOO_MANY = "That's a lot of questions for one hour. Please take a short break and try again.";

/**
 * Block party voice. Each neighborhood room has its own RealtimeKit meeting, and a participant record
 * belongs to one meeting, so the record id is kept per room. `meetingKey`: the room whose voice chat the
 * shopper last joined (where a cap kick goes). hourStart and joins: the hourly join limit.
 */
export type RoomRecord = {
  participants: Partial<Record<string, string>>;
  meetingKey: AnyRoomId | null;
  meetingId?: string | null;
  hourStart: number;
  joins: number;
  visitSeq?: number;
  capScheduleId: string | null;
};
const EMPTY_ROOM: RoomRecord = { participants: {}, meetingKey: null, meetingId: null, hourStart: 0, joins: 0, visitSeq: 0, capScheduleId: null };
export type ShopperAdminOrderSummary = {
  id: string;
  placedAt: number;
  totalCents: number;
  itemCount: number;
  summary: string;
  delivery: string;
  addressText: string | null;
};

export type ShopperAdminSummary = {
  address: DeliveryAddress | null;
  allergies: Allergen[] | null;
  orders: ShopperAdminOrderSummary[];
};

export type ShopperRecord = ShopperState & { orders: Order[]; address: DeliveryAddress | null; orderNoticeDay: string; lastSeenAt: number; lastActiveAt: number; idleCheckIds: string[]; usage: { hourStart: number; turns: number }; recentProductIds: string[]; room: RoomRecord; allergiesChanged: boolean; conversation: ConversationLine[] };
export const MAX_ROOM_JOINS_PER_HOUR = 60; // Requirement 1.6
export const MAX_CONVERSATION_LINES = 40;
// Requirement 14.5 as changed by Addendum A item 20: the server ends a voice visit when the room's hour
// ends (at most ROOM_HOUR_MS after a join), instead of after 20 minutes.
const OTHER_TAB_MESSAGE = "Virtual Mart opened in another tab with your name, so this tab stopped. Use the other tab, or press any key to shop here instead.";
type ConnState = { connectedAt: number; mode: "hold" | "flux"; theme?: "dark" | "light" };
type Hold = { holding: boolean; parts: string[] };

const EMPTY: ShopperRecord = { cart: [], allergies: null, pending: null, orders: [], address: null, orderNoticeDay: "", lastSeenAt: 0, lastActiveAt: 0, idleCheckIds: [], usage: { hourStart: 0, turns: 0 }, recentProductIds: [], room: EMPTY_ROOM, allergiesChanged: false, conversation: [] };
const HISTORY_MESSAGES = 6; // enough for "add one" after a question; less means fewer stale answers copied
// Code-written failure lines are kept out of the model's history: models copied them into later answers
// (2026-11-06: after one apology, every reply started "I am sorry, I am having trouble").
const NOT_HISTORY = [APOLOGY, TOO_MANY, "I haven't changed your cart."];
const VoiceAgent = withVoice(Agent, { historyLimit: 12 });

export class ShopperAgent extends VoiceAgent<Env, ShopperRecord> {
  override initialState: ShopperRecord = EMPTY;
  override tts = new WorkersAITTS(this.env.AI);
  #catalog: Catalog | null = null;
  readonly #timers = new TimerRegistry();
  readonly #holds = new Map<string, Hold>();
  /** The saved allergies when the current turn started, to tell a change by this turn from one made elsewhere. */
  #turnStartAllergies: Allergen[] | null = null;
  /** "Your order is on its way" line spoken before this turn's reply, if any. */
  #turnNotice = "";

  override async onStart(): Promise<void> {
    // Requirement 1.8: after 30 days without a visit, cart, allergies and conversation go together.
    if (this.state.lastSeenAt > 0 && Date.now() - this.state.lastSeenAt > RETENTION_MS) {
      this.#clearVoiceMessages();
      this.setState(EMPTY);
    } else if (Object.keys(EMPTY).some((k) => !(k in this.state))) {
      this.setState({ ...EMPTY, ...this.state }); // state saved before a field was added
    }
    // Before the neighborhood rooms there was one meeting and one participant id; that record is not reused.
    const savedRoom: Partial<RoomRecord> = this.state.room;
    if (!savedRoom.participants) this.setState({ ...this.state, room: { ...EMPTY_ROOM, hourStart: savedRoom.hourStart ?? 0, joins: savedRoom.joins ?? 0 } });
    // Allergy lists saved with the phase 1 names ("peanut", "egg") use Health Canada names now (D77).
    const saved = this.state.allergies;
    if (saved && saved.some((a) => !(ALLERGENS as readonly string[]).includes(a))) this.setState({ ...this.state, allergies: normalizeAllergens(saved) });
    try {
      this.#catalog = await loadCatalog(this.env.DB);
    } catch (err) {
      console.error(JSON.stringify({ event: "catalog_load_failed", cause: String(err) }));
    }
  }

  override createTranscriber() {
    // Product words help speech-to-text recognize "Roma" or "granola" (Flux keyterms option).
    const keyterms = this.#catalog ? [...new Set([...this.#catalog.values()].flatMap((p) => [p.brand, ...p.keywords]))] : [];
    return new WorkersAIFluxSTT(this.env.AI, { keyterms });
  }

  override async onConnect(connection: Connection<ConnState>, _ctx: ConnectionContext): Promise<void> {
    const now = Date.now();
    connection.setState({ connectedAt: now, mode: "hold" });
    // One store tab per username (MAX_TABS_PER_USERNAME = 1, Addendum A item 16): the new tab replaces the
    // old ones. The old page stops on the message or on close code 4004 and does not reconnect by itself.
    for (const other of this.getConnections()) {
      if (other.id === connection.id) continue;
      this.#send(other, { type: "vm_refused", reason: "other_tab", message: OTHER_TAB_MESSAGE });
      other.close(4004, "other tab");
    }
    this.setState({ ...this.state, lastSeenAt: now, lastActiveAt: now });
    this.#send(connection, this.#stateMessage());
    await this.#reportTabs();
    await this.#scheduleIdleChecks();
  }

  override async onClose(connection: Connection): Promise<void> {
    // The voice mixin does not call onCallEnd when a socket closes mid-call, so the 150 s call cap is cleared
    // here too; otherwise a pending timer kept the object awake up to 150 s (cost-auditor, 2026-11-09).
    this.#timers.clear(`call:${connection.id}`);
    this.#timers.clear(`interim:${connection.id}`);
    this.#endHold(connection.id);
    await this.#reportTabs(connection.id);
    if (![...this.getConnections()].some((c) => c.id !== connection.id)) await this.#cancelIdleChecks();
  }

  /**
   * Scheduled 31 and 61 minutes after a tab connects (Requirement 15.5, 15.9). Closes every connection when
   * nobody used the store for 30 minutes, and any connection older than 1 hour. The browser does the same
   * a minute earlier; this is the backstop for a page that did not. Never schedules again.
   */
  async closeIdleConnections(): Promise<void> {
    const now = Date.now();
    const idle = now - this.state.lastActiveAt >= IDLE_DISCONNECT_MS;
    const connections = [...this.getConnections<ConnState>()];
    let closed = 0;
    for (const c of connections) {
      const old = now - (c.state?.connectedAt ?? 0) > CONNECTION_CAP_MS;
      if (!idle && !old) continue;
      if (idle) this.#send(c, { type: "vm_refused", reason: "idle", message: IDLE_MESSAGE });
      else this.#send(c, { type: "vm_refused", reason: "connection_expired", message: HOUR_MESSAGE });
      c.close(idle ? 4002 : 4001, idle ? "idle" : "connection cap");
      closed += 1;
    }
    if (closed) {
      console.info(JSON.stringify({ event: "idle_close", closed, idle }));
      if (closed === connections.length) await this.#kickParticipant(this.state.room.meetingKey, this.state.room.meetingId, "room_idle_kick");
    }
  }

  async #scheduleIdleChecks(): Promise<void> {
    await this.#cancelIdleChecks();
    // cost-cap: two one-shot alarms per connect (IDLE_CHECK_S, HOUR_CHECK_S); closeIdleConnections never schedules
    const idleCheck = await this.schedule(IDLE_CHECK_S, "closeIdleConnections");
    // cost-cap: one-shot, HOUR_CHECK_S; replaced on the next connect, canceled when the last tab closes
    const hourCheck = await this.schedule(HOUR_CHECK_S, "closeIdleConnections");
    this.setState({ ...this.state, idleCheckIds: [idleCheck.id, hourCheck.id] });
  }

  async #cancelIdleChecks(): Promise<void> {
    await Promise.all((this.state.idleCheckIds ?? []).map((id) => this.cancelSchedule(id)));
    if (this.state.idleCheckIds?.length) this.setState({ ...this.state, idleCheckIds: [] });
  }

  /** Open store tabs for this username (Requirement 1.6). The Worker asks before a tab connects. */
  connectionCount(): number {
    return [...this.getConnections()].length;
  }

  async #reportTabs(closingId?: string): Promise<void> {
    const count = [...this.getConnections()].filter((c) => c.id !== closingId).length;
    await this.env.Registry.getByName("main").reportTabs(this.name, count, Date.now());
  }

  override onMessage(connection: Connection<ConnState>, message: string | ArrayBuffer | ArrayBufferView): void {
    if (typeof message !== "string") return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(message);
    } catch {
      return;
    }
    const msg = ClientMessage.safeParse(parsed);
    if (!msg.success) return; // not one of ours (voice protocol messages are handled by the mixin)
    if (this.#expired(connection)) return;
    const hold = this.#hold(connection.id);
    switch (msg.data.type) {
      case "ptt_mode":
        connection.setState({
          connectedAt: connection.state?.connectedAt ?? Date.now(),
          mode: msg.data.mode,
          theme: msg.data.theme ?? connection.state?.theme ?? "dark",
        });
        return;
      case "ptt_down":
        this.setState({ ...this.state, lastActiveAt: Date.now() });
        this.#timers.clear(`flush:${connection.id}`);
        hold.holding = true;
        hold.parts = [];
        return;
      case "ptt_up":
        if (!hold.holding) return;
        hold.holding = false;
        this.#scheduleFlush(connection, RELEASE_GRACE_MS);
        return;
      case "cart_set":
        this.#cartSet(connection, msg.data.productId, msg.data.quantity);
        return;
      case "place_order":
        void this.#checkout(connection, msg.data.delivery, msg.data.payment);
        return;
      case "room_line":
        // The Registry tags the line with this shopper's username, so a page cannot speak for someone else.
        void this.env.Registry.getByName("main").appendRoomLine(this.name, msg.data.text, Date.now());
        return;
    }
  }

  override beforeCallStart(connection: Connection<ConnState>): boolean {
    if (this.#expired(connection)) return false;
    if (!this.#catalog) {
      this.#send(connection, { type: "vm_refused", reason: "catalog_unavailable", message: "The store shelves could not be loaded. Please reload the page in a minute." });
      return false;
    }
    return true;
  }

  override onCallStart(connection: Connection): void {
    // cost-cap: SERVER_CALL_CAP_MS (150 s) ends the call; cleared in onCallEnd
    this.#timers.once(`call:${connection.id}`, SERVER_CALL_CAP_MS, () => {
      console.info(JSON.stringify({ event: "call_cap", connection: connection.id }));
      this.forceEndCall(connection);
    });
  }

  override onCallEnd(connection: Connection): void {
    this.#timers.clear(`call:${connection.id}`);
    this.#timers.clear(`interim:${connection.id}`);
    this.#endHold(connection.id);
  }

  // Hold mode: while F is held, keep every sentence instead of answering it (returning null skips a turn).
  override afterTranscribe(transcript: string, connection: Connection<ConnState>): string | null {
    if ((connection.state?.mode ?? "hold") !== "hold") return transcript;
    const hold = this.#hold(connection.id);
    hold.parts.push(transcript);
    if (!hold.holding) this.#scheduleFlush(connection, AFTER_LAST_PART_MS);
    return null;
  }

  override beforeSynthesize(text: string): string {
    return rewriteForSpeech(text); // Requirement 7.7; the screen keeps the original text
  }

  override async onTurn(transcript: string, context: VoiceTurnContext): Promise<AsyncIterable<string>> {
    const history: History = context.messages
      .flatMap((m) => (m.role === "user" || m.role === "assistant" ? [{ role: m.role, content: m.content }] : []))
      .filter((m) => !NOT_HISTORY.some((line) => m.content.includes(line)))
      .slice(-HISTORY_MESSAGES);
    return this.#reply(transcript, history, context.connection, context.signal);
  }

  async *#reply(text: string, history: History, connection: Connection, signal: AbortSignal): AsyncGenerator<string> {
    const catalog = this.#catalog;
    if (!catalog) {
      yield "Sorry, the store shelves are not loaded. Please reload the page.";
      return;
    }
    if (!this.#countTurn()) {
      this.#send(connection, { type: "vm_refused", reason: "rate_limited", message: TOO_MANY });
      yield TOO_MANY;
      return;
    }
    yield* this.#decide(text, history, catalog, signal, connection as Connection<ConnState>);
  }

  async *#withInterim<T>(
    connection: Connection | undefined,
    turnState: { spoken: boolean },
    signal: AbortSignal,
    work: () => Promise<T>,
  ): AsyncGenerator<string, T, void> {
    const key = `interim:${connection?.id ?? "turn"}`;
    // cost-cap: INTERIM_MS (3 s), one-shot; cleared in finally, onCallEnd and onClose
    return yield* withInterim(this.#timers, key, work, turnState, signal);
  }

  // Decides the reply. Order: answer to a pending question (model reads it, code applies it) ->
  // allergy question on first contact (17.1) -> cart read-out in code -> model turn, which speaks
  // "Let me check." before the model call so the shopper hears something at once (D27, 7.2).
  /** Once a day, the first reply mentions an order placed today that is on its way (user, 2026-11-08). */
  #onItsWayNotice(): string {
    const today = torontoDay(Date.now());
    if (this.state.orderNoticeDay === today) return "";
    const now = Date.now();
    const todays = (this.state.orders ?? []).filter((o) => torontoDay(o.placedAt) === today);
    const last = todays[0];
    if (!last) return "";
    this.setState({ ...this.state, orderNoticeDay: today });
    // A room order waits for its room's hour to end before it goes to the store (Addendum A item 11).
    if (last.delivery.kind === "room" && now < last.delivery.endsAt) return `Your order ${spell(last.id)} goes to the store with your ${last.delivery.roomName} neighbors' orders at ${cityTime(last.delivery.endsAt, last.delivery.city)}, and will be delivered ${DELIVERY_TIME_TEXT}. `;
    const which = todays.length === 1 ? `Your order ${spell(last.id)} is` : `Your ${todays.length} orders from today are`;
    return `${which} on its way and will be delivered ${DELIVERY_TIME_TEXT}. `;
  }

  async *#decide(
    text: string,
    turnHistory: History,
    catalog: Catalog,
    signal: AbortSignal,
    connection?: Connection<ConnState>,
  ): AsyncGenerator<string> {
    const notice = this.#onItsWayNotice();
    this.#turnNotice = notice; // shown at the start of this turn's reply text too (#finish)
    const turnState = { spoken: Boolean(notice) };
    if (notice) yield notice;
    let history = turnHistory;
    let state = this.state;
    // Allergies are read from the saved state at the start of every turn, never from the conversation.
    const allergies = state.allergies ?? [];
    this.#turnStartAllergies = state.allergies;
    // Allergies changed since the last turn (dashboard, or a yes to a spoken change): earlier lines in the
    // conversation may carry old warnings, so the model gets no history this turn (user, 2026-11-09).
    const allergiesChanged = state.allergiesChanged;
    if (allergiesChanged) {
      this.setState({ ...this.state, allergiesChanged: false });
      history = [];
    }
    const requestedTheme = themeTalk(text);
    const talk = allergyTalk(text);
    try {
      // Voice theme switch (Phase 3 F2, Requirement 10.4, 10.5): handled in code with no model call.
      if (requestedTheme !== null) {
        const currentTheme = connection?.state?.theme ?? "dark";
        if (currentTheme === requestedTheme) {
          const already = requestedTheme === "light" ? "Light mode is already on" : "Dark mode is already on";
          return yield this.#finish(text, state, already, "none (code)", []);
        }
        if (connection) {
          connection.setState({
            connectedAt: connection.state?.connectedAt ?? Date.now(),
            mode: connection.state?.mode ?? "hold",
            theme: requestedTheme,
          });
        }
        this.#broadcast({ type: "vm_theme", theme: requestedTheme });
        const switched = requestedTheme === "light" ? "Light mode on." : "Dark mode on.";
        return yield this.#finish(text, state, switched, "none (code)", []);
      }

      // A clear new request replaces a waiting cart question; the allergy question is asked again first,
      // without counting the request as an unclear answer. A change to the allergy list is a new request
      // too, unless the waiting question is about allergies (then it is the answer).
      const allergyPending = state.pending?.kind === "allergy_question" || state.pending?.kind === "allergy_confirm";
      if (state.pending && (isNewRequest(text) || isOrderRequest(text) || isCartQuestion(text) || (talk !== null && !allergyPending))) {
        if (allergyPending) return yield this.#finish(text, state, `First I need one answer, then ask me again. ${questionFor(state.pending, catalog, allergies)}`, "none (code)", []);
        state = { ...state, pending: null };
      }
      // A cart question asked with the old allergy list is asked again with the new one before an answer counts.
      if (allergiesChanged && (state.pending?.kind === "cart_change" || state.pending?.kind === "choice")) {
        const again = { ...state.pending, unclear: 0 };
        return yield this.#finish(text, { ...state, pending: again }, `Your allergies changed. ${savedAllergiesLine(allergies)} So again: ${questionFor(again, catalog, allergies)}`, "none (code)", []);
      }
      if (state.pending) {
        const pending = state.pending;
        const question = questionFor(pending, catalog, allergies);
        const { value: answer, model } = yield* this.#withInterim(connection, turnState, signal, () =>
          withFallback(this.env.AI, (m, s) => classifyAnswer(m, s, pending, question, text), { timeoutMs: CLASSIFY_TIMEOUT_MS, parent: signal }),
        );
        const t = resolveAnswer(state, answer, catalog);
        if (t.effect === "place_order") {
          const request: DeliveryRequest = pending.kind === "place_order" && pending.room ? { kind: "room" } : { kind: "alone" };
          const placed = await this.#placeOrder(request, "on_delivery");
          const reply = this.#finish(text, { ...t.state, cart: this.state.cart }, placed.ok ? placed.spoken : placed.message, model, [], { orderPlaced: placed.ok });
          if (placed.ok) this.#broadcast({ type: "vm_order", order: placed.view, spoken: placed.spoken, notice: placed.notice });
          return yield reply;
        }
        return yield this.#finish(text, t.state, t.reply, model, []);
      }
      if (state.allergies === null) {
        return yield this.#finish(text, { ...state, pending: { kind: "allergy_question", unclear: 0 } }, `Hello, I'm your store assistant. ${ALLERGY_QUESTION}`, "none (code)", []);
      }
      // The shopper's own allergy list, in code (user, 2026-11-09): read it back, or work out the new list
      // and ask to confirm it. The model never changes it.
      if (talk === "ask") {
        return yield this.#finish(text, state, `${savedAllergiesLine(allergies)} I check every product against them. To change them, say for example: I'm allergic to milk, or use your dashboard.`, "none (code)", []);
      }
      if (talk === "change") {
        const { value: list, model } = yield* this.#withInterim(connection, turnState, signal, () =>
          withFallback(this.env.AI, (m, s) => classifyAllergyChange(m, s, allergies, text), { timeoutMs: CLASSIFY_TIMEOUT_MS, parent: signal }),
        );
        if (list === null) {
          return yield this.#finish(text, { ...state, pending: { kind: "allergy_question", unclear: 0 } }, `${savedAllergiesLine(allergies)} Tell me your full list of food allergies now, or say none.`, model, []);
        }
        if (sameAllergies(list, allergies)) return yield this.#finish(text, state, `Nothing to change. ${savedAllergiesLine(allergies)}`, model, []);
        const confirm: Pending = { kind: "allergy_confirm", allergens: list, unclear: 0 };
        return yield this.#finish(text, { ...state, pending: confirm }, `${savedAllergiesLine(allergies)} ${questionFor(confirm, catalog, allergies)}`, model, []);
      }
      if (isOrderRequest(text)) {
        if (!this.state.address) {
          return yield this.#finish(text, state, ADDRESS_REQUIRED_FOR_ORDER_REFUSAL, "none (code)", []);
        }
        const empty = state.cart.length === 0;
        // In a room and not checked out yet: the order shares that room's delivery (Addendum A item 5).
        const mine = empty ? null : (await this.env.Registry.getByName("main").roomsOverview(this.name, Date.now())).mine;
        const ask: Pending = mine && !mine.checkedOut ? { kind: "place_order", unclear: 0, room: mine.name } : { kind: "place_order", unclear: 0 };
        const reply = empty ? "Your cart is empty, so there is nothing to order yet. What can I find for you?" : `${cartReadout(state, catalog)} ${questionFor(ask, catalog, allergies)}`;
        return yield this.#finish(text, empty ? state : { ...state, pending: ask }, reply, "none (code)", []);
      }
      if (isCartQuestion(text)) return yield this.#finish(text, state, cartReadout(state, catalog), "none (code)", []);
      if (isBareYes(text)) {
        const bare = resolveBareYes(state, this.state.recentProductIds, catalog);
        if (bare !== null) {
          return yield this.#finish(text, bare.state, bare.reply, "none (code)", []);
        }
      }
      yield "Let me check. ";
      const recent = this.state.recentProductIds.flatMap((id) => catalog.get(id) ?? []);
      const { value: outcome, model } = await withFallback(this.env.AI, (m, s) => modelTurn(m, s, text, state, catalog, history, recent), { timeoutMs: TURN_TIMEOUT_MS, isEmpty: (o) => o.modelSilent, parent: signal });
      yield this.#finish(text, outcome.state, outcome.reply, model, outcome.shown);
    } catch (err) {
      if (!(err instanceof ModelsUnavailableError)) throw err;
      // Requirement 7.5: both models failed; apologise and leave the cart unchanged.
      this.#broadcast({ type: "vm_turn", heard: text, reply: APOLOGY, model: "none (both models failed)", shown: [] });
      yield APOLOGY;
    }
  }

  /**
   * Saves the turn's result, shows it, and returns the line to speak. If the allergy list was changed
   * elsewhere (the dashboard) while this turn ran, the answer was worked out with the old list: nothing from
   * the turn is applied, and the shopper is asked to ask again (accuracy first). The list itself is only
   * written when this turn changed it, so a dashboard change is never overwritten.
   */
  #finish(heard: string, next: ShopperState, said: string, model: string, shown: Product[], opts: { orderPlaced?: boolean } = {}): string {
    const start = this.#turnStartAllergies;
    const changedElsewhere = !sameAllergies(this.state.allergies, start);
    const changedByTurn = !sameAllergies(next.allergies, start);
    const discard = changedElsewhere && !opts.orderPlaced;
    const spoken = discard ? `Your allergies just changed while I was answering. ${savedAllergiesLine(this.state.allergies ?? [])} I did not change anything, so please ask me again.` : said;
    const reply = `${this.#turnNotice}${spoken}`;
    this.#turnNotice = "";
    const shownNow = discard ? [] : shown;
    const recentProductIds = shownNow.length ? shownNow.map((p) => p.id) : this.state.recentProductIds;
    // Keep store assistant chat across Dashboard <-> Store navigation until an order is completed.
    const conversation: ConversationLine[] = opts.orderPlaced
      ? []
      : [...(this.state.conversation ?? []), { role: "shopper" as const, text: heard }, { role: "assistant" as const, text: reply }].slice(-MAX_CONVERSATION_LINES);
    if (discard) this.setState({ ...this.state, recentProductIds, conversation });
    else this.setState({ ...this.state, cart: next.cart, allergies: changedByTurn ? next.allergies : this.state.allergies, pending: next.pending, recentProductIds, allergiesChanged: this.state.allergiesChanged || changedByTurn, conversation });
    this.#broadcast(this.#stateMessage());
    this.#broadcast({ type: "vm_turn", heard, reply, model, shown: shownNow });
    return spoken;
  }

  // ---- Block party (Requirement 10, 14; called by the Worker over RPC) ---------------------------------

  /**
   * Join token for the voice chat of the shopper's room. The Worker checks first that the shopper holds a
   * place in that room (Registry), so the room size is the Registry's place limit. `endsAt` is the end of
   * the room's hour: the server removes the shopper from the voice chat then, whatever the browser does.
   */
  async joinRoom(key: AnyRoomId, endsAt: number, meetingId?: string): Promise<{ ok: true; token: string; visit: number } | { ok: false; reason: "rate_limited" | "ended" }> {
    const now = Date.now();
    if (endsAt <= now) return { ok: false, reason: "ended" };
    const room = now - this.state.room.hourStart >= HOUR_MS ? { ...this.state.room, hourStart: now, joins: 0 } : this.state.room;
    if (room.joins >= MAX_ROOM_JOINS_PER_HOUR) return { ok: false, reason: "rate_limited" };
    // Still in another room's voice chat (changed rooms on the dashboard): leave it first.
    if (room.meetingKey && room.meetingKey !== key) await this.endRoomVisit();
    // Key participants by meetingId for private rooms so a creator's reused meeting reuses one participant record
    // and the participants map stays bounded (at most 4 fixed rooms + 15 creator meetings).
    const participantKey = meetingId ?? key;
    const { participantId, token } = await joinToken(
      await roomConfig(this.env, key, meetingId),
      this.name,
      room.participants[participantKey] ?? null,
    );
    const capId = this.state.room.capScheduleId;
    if (capId) await this.cancelSchedule(capId);
    // cost-cap: one-shot at the room's end, at most ROOM_HOUR_MS away (Math.min below); endRoomVisit never schedules again
    const cap = await this.schedule(new Date(Math.min(endsAt, now + ROOM_HOUR_MS)), "endRoomVisit");
    const visit = (this.state.room.visitSeq ?? 0) + 1;
    this.setState({
      ...this.state,
      lastActiveAt: now,
      room: {
        ...room,
        participants: { ...room.participants, [participantKey]: participantId },
        meetingKey: key,
        meetingId: meetingId ?? null,
        joins: room.joins + 1,
        visitSeq: visit,
        capScheduleId: cap.id,
      },
    });
    return { ok: true, token, visit };
  }

  /**
   * The page left the voice chat (2 s after J release, tab hidden, or page unload). Kicks the participant on
   * the server as a backstop in case client-side meeting.leave() failed or was cut off by pagehide, while
   * keeping the end-of-hour cap scheduled in case a page reuses its cached token. If `visit` is older than
   * `visitSeq`, a newer join has already started and is left untouched.
   */
  async leaveRoom(visit?: number): Promise<void> {
    this.setState({ ...this.state, lastActiveAt: Date.now() });
    const currentVisit = this.state.room.visitSeq ?? 0;
    if (visit !== undefined && visit !== currentVisit) return;
    await this.#kickParticipant(this.state.room.meetingKey, this.state.room.meetingId, "room_leave_kick");
  }

  /** The shopper left their room or moved to another one on the dashboard: end any voice visit now. */
  async roomChanged(key: AnyRoomId | null): Promise<void> {
    const current = this.state.room.meetingKey;
    if (current && current !== key) await this.endRoomVisit();
  }

  // ---- Dashboard (Addendum A item 18, D92; called by the Worker over RPC) --------------------------

  async getOrderViews(): Promise<OrderView[]> {
    return this.#orderViews();
  }

  getProfile(): { allergies: Allergen[] | null; address: DeliveryAddress | null } {
    return { allergies: this.state.allergies, address: this.state.address ?? null };
  }

  /** Saves the shopper's private delivery address and selected hub on the dashboard. */
  setAddress(address: DeliveryAddress): DeliveryAddress {
    this.setState({ ...this.state, address, lastActiveAt: Date.now() });
    return address;
  }

  /** Admin summary for scripts/users.mjs list (address, allergies, and recent orders). */
  async getAdminSummary(): Promise<ShopperAdminSummary> {
    // Totals as they are now: a room order's share is tentative until its hour ends, then final.
    const orders = (await this.#orderViews())
      .map((o): ShopperAdminOrderSummary => {
        const summary = o.lines.map((l) => `${l.quantity} × ${l.shortName}`).join(", ");
        const delivery = o.delivery.kind === "room" ? `Room (${o.delivery.roomName}, ${o.feeFinal ? "final" : "tentative"})` : "Alone";
        const addr = o.address;
        const addressText = addr
          ? `${addr.street}, ${addr.postalCode} (${cityInfo(addr.city).name} · hub ${addr.hubCode})`
          : null;
        return {
          id: o.id,
          placedAt: o.placedAt,
          totalCents: o.currentTotalCents,
          itemCount: o.itemCount,
          summary,
          delivery,
          addressText,
        };
      });
    return {
      address: this.state.address ?? null,
      allergies: this.state.allergies,
      orders,
    };
  }

  /** Allergies changed on the dashboard. A waiting allergy question is answered by this. */
  setAllergies(allergies: Allergen[]): Allergen[] {
    const saved = normalizeAllergens(allergies);
    const pending = this.state.pending?.kind === "allergy_question" || this.state.pending?.kind === "allergy_confirm" ? null : this.state.pending;
    // The next turn reads the new list and gets no old conversation (#decide); a turn running now is not applied (#finish).
    this.setState({ ...this.state, allergies: saved, pending, lastActiveAt: Date.now(), allergiesChanged: !sameAllergies(saved, this.state.allergies) || this.state.allergiesChanged });
    this.#broadcast(this.#stateMessage());
    return saved;
  }

  /**
   * Admin script (D67): deletes everything this shopper has (cart, allergies, conversation, alarms) and
   * closes their tabs. Leaves the block party first. The SDK's destroy() deletes all storage and ends the
   * object; the next sign-in with this name starts empty.
   */
  async forgetShopper(): Promise<void> {
    for (const c of this.getConnections()) c.close(4003, "account removed");
    await this.endRoomVisit();
    await this.destroy();
  }

  /**
   * Scheduled for the end of the room's hour at each join (and called when the shopper leaves or changes
   * rooms): removes the shopper from that room's voice chat whatever the browser does. Never schedules.
   */
  async endRoomVisit(): Promise<void> {
    const key = this.state.room.meetingKey;
    const meetingId = this.state.room.meetingId;
    const capId = this.state.room.capScheduleId;
    this.setState({ ...this.state, room: { ...this.state.room, meetingKey: null, meetingId: null, capScheduleId: null } });
    if (capId) await this.cancelSchedule(capId); // no-op when this call is that alarm
    await this.#kickParticipant(key, meetingId, "room_cap_kick");
  }

  async #kickParticipant(key: AnyRoomId | null, meetingId: string | null | undefined, event: string): Promise<void> {
    const participantKey = meetingId ?? key;
    const id = participantKey ? (this.state.room.participants[participantKey] ?? (key ? this.state.room.participants[key] : undefined)) : undefined;
    if (!key || !id) return;
    try {
      const removed = await kick(await roomConfig(this.env, key, meetingId ?? undefined), id);
      console.info(JSON.stringify({ event, room: key, removed }));
    } catch (err) {
      // Logged, not thrown: a thrown alarm would be retried. The next join schedules a new cap anyway.
      console.error(JSON.stringify({ event: `${event}_failed`, cause: String(err) }));
    }
  }

  /** Cart buttons: change the cart at once through the Cart_Reducer, then one status line (Requirement 7.3). */
  #cartSet(connection: Connection, productId: string, quantity: number): void {
    const catalog = this.#catalog;
    if (!catalog) return;
    const current = this.state.cart.find((l) => l.productId === productId)?.quantity ?? 0;
    if (quantity === current) return;
    const result = quantity === 0 ? applyCartChange(this.state.cart, { action: "remove", productId, quantity: 1 }, catalog) : applyCartChange(this.state.cart, { action: "set_quantity", productId, quantity }, catalog);
    if (!result.ok) return;
    this.setState({ ...this.state, cart: result.cart, lastActiveAt: Date.now() });
    this.#broadcast(this.#stateMessage());
    const name = catalog.get(productId)?.shortName ?? "That item";
    let what: string;
    if (quantity === 0) what = `Removed ${name} from your cart.`;
    else if (quantity > current) what = `Added ${quantity - current} ${name}. ${name}: ${quantity}.`;
    else what = `Removed ${current - quantity} ${name}. ${name}: ${quantity}.`;
    this.#send(connection, { type: "vm_status", text: `${what} ${cartStatusLine(result.cart, catalog)}` });
  }

  /** Places the order from the cart (Requirement 8.6). Totals are worked out again here, never trusted. */
  async #placeOrder(request: DeliveryRequest, payment: Payment): Promise<{ ok: true; view: OrderView; spoken: string; notice: string | null } | { ok: false; message: string }> {
    const catalog = this.#catalog;
    if (!catalog) return { ok: false, message: "The store shelves could not be loaded. Please try again in a minute." };
    const savedAddress = this.state.address ?? null;
    if (!savedAddress) return { ok: false, message: ADDRESS_REQUIRED_FOR_ORDER_REFUSAL };
    if (this.state.cart.length === 0) return { ok: false, message: "Your cart is empty, so there is nothing to order yet." };
    const now = Date.now();
    const registry = this.env.Registry.getByName("main");
    const id = `VM-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const lines = this.#cartView(catalog).lines;
    let delivery: Order["delivery"] = { kind: "alone" };
    let fee = DELIVERY_FEE_CENTS;
    let roomOrders: number | null = null;
    let notice: string | null = null;
    if (request.kind === "room") {
      const overview = await registry.roomsOverview(this.name, now);
      if (overview.mine && overview.mine.area.city !== savedAddress.city) {
        return {
          ok: false,
          message: `Your room (${overview.mine.name}) does not match your saved ${cityInfo(savedAddress.city).name} delivery address. Leave the room or update your address on your dashboard.`,
        };
      }
      // Recorded in the room first, so an order is never kept for a room that refused it.
      const items = lines.map((l) => `${l.quantity} × ${l.shortName}`).join(", ");
      const r = await registry.checkoutInRoom(this.name, id, items, orderTotals(this.state.cart, catalog, 0).itemsCents, now);
      if (!r.ok)
        return {
          ok: false,
          message: r.reason === "checked_out" ? "You already placed an order in this room's hour. This order can be delivered to you alone instead." : "You are not in a neighborhood room right now, so there is no shared delivery. Choose a room on your dashboard, or deliver alone.",
        };
      delivery = { kind: "room", hourId: r.room.hourId, roomName: r.room.name, endsAt: r.room.endsAt, city: r.room.area.city };
      fee = r.shareNowCents;
      roomOrders = r.orders;
      notice = `${this.name} checked out: ${r.orders} order${r.orders === 1 ? "" : "s"} in ${r.room.name} now share the $10.00 delivery, sent to the store at ${cityTime(r.room.endsAt, r.room.area.city)}.`;
    }
    const totals = orderTotals(this.state.cart, catalog, fee);
    const order: Order = { id, placedAt: now, lines, ...totals, delivery, deliveryFeeCents: fee, payment, address: savedAddress };
    const kept = [order, ...(this.state.orders ?? [])].filter((o) => now - o.placedAt < ORDER_RETENTION_MS).slice(0, MAX_ORDERS_KEPT);
    // Save the order first, right after the room recorded it, so nothing that can fail sits between the two.
    this.setState({ ...this.state, cart: [], pending: null, recentProductIds: [], conversation: [], orders: kept, lastActiveAt: now });
    // Then clear the store assistant chat history so the next shopping trip starts fresh.
    this.#clearVoiceMessages();
    this.#broadcast(this.#stateMessage());
    const paid = payment === "on_delivery" ? "paid when it arrives" : "paid with the demo card";
    const how =
      delivery.kind === "room"
        ? `shared with your ${delivery.roomName} neighbors. Your delivery share is tentative: ${formatDollars(fee)} for now, and smaller if more neighbors place orders before ${cityTime(delivery.endsAt, delivery.city)}. Then your share and total become final, you are charged the final price, and the room's orders go to the store`
        : "delivered to you alone";
    const spoken = `Thank you. Order ${id.split("").join(" ")} is placed: ${totals.itemCount} item${totals.itemCount === 1 ? "" : "s"}, ${formatDollars(order.totalCents)} with tax${delivery.kind === "room" ? " for now" : ""}, ${paid}, ${how}. It will be delivered ${DELIVERY_TIME_TEXT}.`;
    const view: OrderView = { ...order, currentFeeCents: fee, currentTaxCents: order.taxCents, currentTotalCents: order.totalCents, roomOrders, feeFinal: delivery.kind !== "room", status: delivery.kind === "room" ? "waiting" : "on_its_way" };
    return { ok: true, view, spoken, notice };
  }

  /**
   * Empties the voice mixin's conversation table. The mixin creates that table only on the shopper's first
   * spoken or typed turn, so a shopper who never talked has none: deleting from it would throw "no such table".
   */
  #clearVoiceMessages(): void {
    try {
      const exists = this.sql<{ name: string }>`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'cf_voice_messages'`;
      if (exists.length > 0) void this.sql`DELETE FROM cf_voice_messages`;
    } catch (err) {
      // Clearing old chat is housekeeping; it must never stop an order or a reset that is already saved.
      console.error(JSON.stringify({ event: "voice_messages_clear_failed", cause: String(err) }));
    }
  }

  async #checkout(connection: Connection, request: DeliveryRequest, payment: Payment): Promise<void> {
    const placed = await this.#placeOrder(request, payment).catch((err: unknown) => {
      // The page waits on "Placing your order..." until it gets vm_order or vm_refused, so always answer.
      console.error(JSON.stringify({ event: "order_failed", cause: String(err) }));
      return { ok: false as const, message: ORDER_FAILED_REFUSAL };
    });
    if (!placed.ok) {
      this.#send(connection, { type: "vm_refused", reason: "order_refused", message: placed.message });
      return;
    }
    this.#send(connection, { type: "vm_order", order: placed.view, spoken: placed.spoken, notice: placed.notice });
  }

  /** "Your orders": room shares are read now, so a neighbor checking out shows at once. */
  async #orderViews(): Promise<OrderView[]> {
    const now = Date.now();
    const today = torontoDay(now);
    const orders = (this.state.orders ?? []).filter((o) => now - o.placedAt < ORDER_RETENTION_MS);
    const ids = [...new Set(orders.flatMap((o) => (o.delivery.kind === "room" ? [o.delivery.hourId] : [])))];
    const shares = ids.length ? await this.env.Registry.getByName("main").hourShares(ids, this.name, now) : {};
    return orders.map((o): OrderView => {
      const s = o.delivery.kind === "room" ? shares[o.delivery.hourId] : undefined;
      const fee = s?.shareCents ?? o.deliveryFeeCents;
      const final = o.delivery.kind !== "room" || !s || s.final;
      const sentAt = o.delivery.kind === "room" ? o.delivery.endsAt : o.placedAt;
      const t = totalWithDelivery(o.itemsCents, fee);
      const status = !final ? "waiting" : torontoDay(sentAt) === today ? "on_its_way" : "delivered";
      return { ...o, taxCents: o.taxCents ?? 0, currentFeeCents: fee, currentTaxCents: t.taxCents, currentTotalCents: t.totalCents, roomOrders: s?.orders ?? null, feeFinal: final, status };
    });
  }

  #countTurn(): boolean {
    const now = Date.now();
    const usage = now - this.state.usage.hourStart >= HOUR_MS ? { hourStart: now, turns: 0 } : this.state.usage;
    if (usage.turns >= MAX_TURNS_PER_HOUR) return false;
    this.setState({ ...this.state, usage: { ...usage, turns: usage.turns + 1 } });
    return true;
  }

  #expired(connection: Connection<ConnState>): boolean {
    const at = connection.state?.connectedAt ?? 0;
    if (Date.now() - at <= CONNECTION_CAP_MS) return false;
    this.#send(connection, { type: "vm_refused", reason: "connection_expired", message: HOUR_MESSAGE });
    connection.close(4001, "connection cap");
    return true;
  }

  #hold(connectionId: string): Hold {
    const existing = this.#holds.get(connectionId);
    if (existing) return existing;
    const created: Hold = { holding: false, parts: [] };
    this.#holds.set(connectionId, created);
    return created;
  }

  #scheduleFlush(connection: Connection, ms: number): void {
    // cost-cap: one-shot, at most RELEASE_GRACE_MS, only during an open call; cleared in onCallEnd
    this.#timers.once(`flush:${connection.id}`, ms, () => {
      const hold = this.#holds.get(connection.id);
      const text = (hold?.parts ?? []).join(" ").replace(/\s+/g, " ").trim();
      if (hold) hold.parts = [];
      this.#send(connection, { type: "vm_utterance", text });
    });
  }

  #endHold(connectionId: string): void {
    this.#timers.clear(`flush:${connectionId}`);
    this.#holds.delete(connectionId);
  }

  #cartView(catalog: Catalog | null): CartView {
    const lines = this.state.cart.map((l) => {
      const p = catalog?.get(l.productId);
      const price = p?.priceCents ?? 0;
      const unit = p ? unitPriceCents(p) : 0;
      return { productId: l.productId, name: p?.name ?? l.productId, shortName: p?.shortName ?? l.productId, brand: p?.brand ?? "", sizeText: p?.sizeText ?? "", unit: p?.unit ?? "each", image: p?.image ?? null, quantity: l.quantity, priceCents: price, unitPriceCents: unit, savedCents: (price - unit) * l.quantity, lineTotalCents: unit * l.quantity };
    });
    const totals = catalog ? cartTotals(this.state.cart, catalog) : { itemCount: cartItemCount(this.state.cart), subtotalCents: 0, savingsCents: 0, totalCents: 0 };
    const taxCents = hstCents(totals.totalCents);
    return { lines, ...totals, taxCents, withTaxCents: totals.totalCents + taxCents, statusLine: catalog ? cartStatusLine(this.state.cart, catalog) : "" };
  }

  #stateMessage(): ServerMessage {
    const catalog = this.#catalog;
    const p = this.state.pending;
    return {
      type: "vm_state",
      cart: this.#cartView(catalog),
      allergies: this.state.allergies,
      question: p && catalog ? questionFor(p, catalog, this.state.allergies ?? []) : null,
      conversation: this.state.conversation ?? [],
    };
  }

  #send(connection: Connection, msg: ServerMessage): void {
    connection.send(JSON.stringify(msg));
  }

  #broadcast(msg: ServerMessage): void {
    // Both tabs of one username share one assistant and cart (D45).
    this.broadcast(JSON.stringify(msg));
  }
}

/** "V M - A B C" so text-to-speech reads an order number letter by letter. */
function spell(id: string): string {
  return id.split("").join(" ");
}

function isCartQuestion(text: string): boolean {
  return /\b(cart|basket)\b/i.test(text) && /\b(what|read|list|how much|total|in my)\b/i.test(text);
}

function cartReadout(state: ShopperState, catalog: Catalog): string {
  if (state.cart.length === 0) return "Your cart is empty.";
  const lines = state.cart.map((l) => `${l.quantity} of ${catalog.get(l.productId)?.name ?? "an unknown product"}`);
  return `You have ${lines.join(", ")}. ${cartStatusLine(state.cart, catalog)}`;
}
