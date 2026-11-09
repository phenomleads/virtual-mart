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
import { DELIVERY_FEE_CENTS, DELIVERY_TIME_TEXT, isOrderRequest, torontoDay, totalWithDelivery, MAX_ORDERS_KEPT, memberShare, orderTotals, ORDER_RETENTION_MS, torontoTime, type DeliveryRequest, type Order, type OrderView, type Payment } from "../shared/orders";
import { ALLERGENS, normalizeAllergens, type Catalog, type Product } from "../shared/catalog";
import { ALLERGY_QUESTION, cartStatusLine, isNewRequest, questionFor, resolveAnswer, type ShopperState } from "../shared/conversation";
import { ClientMessage, type CartView, type ServerMessage } from "../shared/protocol";
import { rewriteForSpeech } from "../shared/speech-rewriter";
import { TimerRegistry } from "../shared/timers";
import { classifyAnswer } from "./assistant/classify";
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
const APOLOGY = "Sorry, I'm having trouble right now. Your cart is unchanged. Please hold F and try again in a moment.";
const IDLE_MESSAGE = "You were away for 30 minutes, so Virtual Mart paused. Press any key to come back.";
const HOUR_MESSAGE = "You've been in the store for an hour, so Virtual Mart paused. Press any key to keep shopping.";
const TOO_MANY = "That's a lot of questions for one hour. Please take a short break and try again.";

export type RoomRecord = { participantId: string | null; hourStart: number; joins: number; capScheduleId: string | null };
export type ShopperRecord = ShopperState & { orders: Order[]; orderNoticeDay: string; lastSeenAt: number; lastActiveAt: number; idleCheckIds: string[]; usage: { hourStart: number; turns: number }; recentProductIds: string[]; room: RoomRecord };
export const MAX_ROOM_JOINS_PER_HOUR = 60; // Requirement 1.6
export const ROOM_SERVER_CAP_S = 20 * 60; // Requirement 14.5: server ends a room visit after 20 minutes
type ConnState = { connectedAt: number; mode: "hold" | "flux" };
type Hold = { holding: boolean; parts: string[] };

const EMPTY: ShopperRecord = { cart: [], allergies: null, pending: null, orders: [], orderNoticeDay: "", lastSeenAt: 0, lastActiveAt: 0, idleCheckIds: [], usage: { hourStart: 0, turns: 0 }, recentProductIds: [], room: { participantId: null, hourStart: 0, joins: 0, capScheduleId: null } };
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
  /** "Your order is on its way" line spoken before this turn's reply, if any. */
  #turnNotice = "";

  override async onStart(): Promise<void> {
    // Requirement 1.8: after 30 days without a visit, cart, allergies and conversation go together.
    if (this.state.lastSeenAt > 0 && Date.now() - this.state.lastSeenAt > RETENTION_MS) {
      void this.sql`DELETE FROM cf_voice_messages`; // the voice mixin's conversation table
      this.setState(EMPTY);
    } else if (Object.keys(EMPTY).some((k) => !(k in this.state))) {
      this.setState({ ...EMPTY, ...this.state }); // state saved before a field was added
    }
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
    this.setState({ ...this.state, lastSeenAt: now, lastActiveAt: now });
    this.#send(connection, this.#stateMessage());
    await this.#reportTabs();
    await this.#scheduleIdleChecks();
  }

  override async onClose(connection: Connection): Promise<void> {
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
    let closed = 0;
    for (const c of this.getConnections<ConnState>()) {
      const old = now - (c.state?.connectedAt ?? 0) > CONNECTION_CAP_MS;
      if (!idle && !old) continue;
      if (idle) this.#send(c, { type: "vm_refused", reason: "idle", message: IDLE_MESSAGE });
      else this.#send(c, { type: "vm_refused", reason: "connection_expired", message: HOUR_MESSAGE });
      c.close(idle ? 4002 : 4001, idle ? "idle" : "connection cap");
      closed += 1;
    }
    if (closed) console.info(JSON.stringify({ event: "idle_close", closed, idle }));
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
        connection.setState({ connectedAt: connection.state?.connectedAt ?? Date.now(), mode: msg.data.mode });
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
      case "orders_get":
        void this.#sendOrders(connection);
        return;
      case "groups_get":
        void this.#sendGroups(connection);
        return;
      case "group_leave":
        void this.#leaveGroup(connection, msg.data.orderId);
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
    yield* this.#decide(text, history, catalog, signal);
  }

  // Decides the reply. Order: answer to a pending question (model reads it, code applies it) ->
  // allergy question on first contact (17.1) -> cart read-out in code -> model turn, which speaks
  // "Let me check." before the model call so the shopper hears something at once (D27, 7.2).
  /** Once a day, the first reply mentions an order placed today that is on its way (user, 2026-11-08). */
  #onItsWayNotice(): string {
    const today = torontoDay(Date.now());
    if (this.state.orderNoticeDay === today) return "";
    const todays = (this.state.orders ?? []).filter((o) => torontoDay(o.placedAt) === today);
    const last = todays[0];
    if (!last) return "";
    this.setState({ ...this.state, orderNoticeDay: today });
    const which = todays.length === 1 ? `Your order ${last.id.split("").join(" ")} is` : `Your ${todays.length} orders from today are`;
    return `${which} on its way and will be delivered ${DELIVERY_TIME_TEXT}. `;
  }

  async *#decide(text: string, history: History, catalog: Catalog, signal: AbortSignal): AsyncGenerator<string> {
    const notice = this.#onItsWayNotice();
    this.#turnNotice = notice; // shown at the start of this turn's reply text too (#finish)
    if (notice) yield notice;
    let state = this.state;
    const allergies = state.allergies ?? [];
    try {
      // A clear new request replaces a waiting cart question; the allergy question is asked again first,
      // without counting the request as an unclear answer.
      if (state.pending && (isNewRequest(text) || isOrderRequest(text) || isCartQuestion(text))) {
        if (state.pending.kind === "allergy_question" || state.pending.kind === "allergy_confirm") {
          const reply = `First I need one answer, then ask me again. ${questionFor(state.pending, catalog, allergies)}`;
          this.#finish(text, state, reply, "none (code)", []);
          yield reply;
          return;
        }
        state = { ...state, pending: null };
      }
      if (state.pending) {
        const pending = state.pending;
        const question = questionFor(pending, catalog, allergies);
        const { value: answer, model } = await withFallback(this.env.AI, (m, s) => classifyAnswer(m, s, pending, question, text), { timeoutMs: CLASSIFY_TIMEOUT_MS, parent: signal });
        const t = resolveAnswer(state, answer, catalog);
        if (t.effect === "place_order") {
          const placed = await this.#placeOrder({ kind: "alone" }, "on_delivery");
          const reply = placed.ok ? placed.spoken : placed.message;
          this.#finish(text, { ...t.state, cart: this.state.cart }, reply, model, []);
          if (placed.ok) this.#broadcast({ type: "vm_order", order: placed.view, spoken: placed.spoken, notice: null });
          yield reply;
          return;
        }
        this.#finish(text, t.state, t.reply, model, []);
        yield t.reply;
        return;
      }
      if (state.allergies === null) {
        const reply = `Hello, I'm your store assistant. ${ALLERGY_QUESTION}`;
        this.#finish(text, { ...state, pending: { kind: "allergy_question", unclear: 0 } }, reply, "none (code)", []);
        yield reply;
        return;
      }
      if (isOrderRequest(text)) {
        const empty = state.cart.length === 0;
        const reply = empty ? "Your cart is empty, so there is nothing to order yet. What can I find for you?" : `${cartReadout(state, catalog)} ${questionFor({ kind: "place_order", unclear: 0 }, catalog, allergies)}`;
        this.#finish(text, empty ? state : { ...state, pending: { kind: "place_order", unclear: 0 } }, reply, "none (code)", []);
        yield reply;
        return;
      }
      if (isCartQuestion(text)) {
        const reply = cartReadout(state, catalog);
        this.#finish(text, state, reply, "none (code)", []);
        yield reply;
        return;
      }
      yield "Let me check. ";
      const recent = this.state.recentProductIds.flatMap((id) => catalog.get(id) ?? []);
      const { value: outcome, model } = await withFallback(this.env.AI, (m, s) => modelTurn(m, s, text, state, catalog, history, recent), { timeoutMs: TURN_TIMEOUT_MS, isEmpty: (o) => o.modelSilent, parent: signal });
      this.#finish(text, outcome.state, outcome.reply, model, outcome.shown);
      yield outcome.reply;
    } catch (err) {
      if (!(err instanceof ModelsUnavailableError)) throw err;
      // Requirement 7.5: both models failed; apologise and leave the cart unchanged.
      this.#broadcast({ type: "vm_turn", heard: text, reply: APOLOGY, model: "none (both models failed)", shown: [] });
      yield APOLOGY;
    }
  }

  #finish(heard: string, next: ShopperState, said: string, model: string, shown: Product[]): void {
    const reply = `${this.#turnNotice}${said}`;
    this.#turnNotice = "";
    const recentProductIds = shown.length ? shown.map((p) => p.id) : this.state.recentProductIds;
    this.setState({ ...this.state, cart: next.cart, allergies: next.allergies, pending: next.pending, recentProductIds });
    this.#broadcast(this.#stateMessage());
    this.#broadcast({ type: "vm_turn", heard, reply, model, shown });
  }

  // ---- Block party (Requirement 10, 14; called by the Worker over RPC) ---------------------------------

  /** Join token for the default block party. Admission (room size) is checked by the Registry first. */
  async joinRoom(): Promise<{ ok: true; token: string } | { ok: false; reason: "rate_limited" }> {
    const now = Date.now();
    const room = now - this.state.room.hourStart >= HOUR_MS ? { ...this.state.room, hourStart: now, joins: 0 } : this.state.room;
    if (room.joins >= MAX_ROOM_JOINS_PER_HOUR) return { ok: false, reason: "rate_limited" };
    const { participantId, token } = await joinToken(await roomConfig(this.env), this.name, room.participantId);
    if (room.capScheduleId) await this.cancelSchedule(room.capScheduleId);
    // cost-cap: ROOM_SERVER_CAP_S (20 min), one-shot; endRoomVisit never schedules again
    const cap = await this.schedule(ROOM_SERVER_CAP_S, "endRoomVisit");
    this.setState({ ...this.state, lastActiveAt: now, room: { ...room, joins: room.joins + 1, participantId, capScheduleId: cap.id } });
    return { ok: true, token };
  }

  /** The shopper left by themselves: the server cap is no longer needed. */
  async leaveRoom(): Promise<void> {
    const id = this.state.room.capScheduleId;
    if (id) await this.cancelSchedule(id);
    this.setState({ ...this.state, room: { ...this.state.room, capScheduleId: null } });
  }

  /**
   * Admin script (D67): deletes everything this shopper has (cart, allergies, conversation, alarms) and
   * closes their tabs. Leaves the block party first. The SDK's destroy() deletes all storage and ends the
   * object; the next sign-in with this name starts empty.
   */
  async forgetShopper(): Promise<void> {
    for (const c of this.getConnections()) c.close(4003, "account removed");
    try {
      const id = this.state.room.participantId;
      if (id) await kick(await roomConfig(this.env), id);
    } catch (err) {
      console.error(JSON.stringify({ event: "forget_kick_failed", cause: String(err) }));
    }
    await this.destroy();
  }

  /** Scheduled 20 minutes after a join: removes the shopper from the room whatever the browser does. */
  async endRoomVisit(): Promise<void> {
    this.setState({ ...this.state, room: { ...this.state.room, capScheduleId: null } });
    const id = this.state.room.participantId;
    if (!id) return;
    try {
      const removed = await kick(await roomConfig(this.env), id);
      console.info(JSON.stringify({ event: "room_cap_kick", removed }));
    } catch (err) {
      // Logged, not thrown: a thrown alarm would be retried. The next join schedules a new cap anyway.
      console.error(JSON.stringify({ event: "room_cap_kick_failed", cause: String(err) }));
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
    const what = quantity === 0 ? `${name} removed.` : `${name}: ${quantity}.`;
    this.#send(connection, { type: "vm_status", text: `${what} ${cartStatusLine(result.cart, catalog)}` });
  }

  /** Places the order from the cart (Requirement 8.6). Totals are worked out again here, never trusted. */
  async #placeOrder(request: DeliveryRequest, payment: Payment): Promise<{ ok: true; view: OrderView; spoken: string; notice: string | null } | { ok: false; message: string }> {
    const catalog = this.#catalog;
    if (!catalog) return { ok: false, message: "The store shelves could not be loaded. Please try again in a minute." };
    if (this.state.cart.length === 0) return { ok: false, message: "Your cart is empty, so there is nothing to order yet." };
    const now = Date.now();
    const registry = this.env.Registry.getByName("main");
    let delivery: Order["delivery"] = { kind: "alone" };
    let fee = DELIVERY_FEE_CENTS;
    let members: number | null = null;
    let notice: string | null = null;
    if (request.kind === "new_group") {
      const g = await registry.openGroup(this.name, now);
      delivery = { kind: "group", groupId: g.id, closesAt: g.closesAt };
      members = 1;
      notice = `${this.name} started a group delivery. Neighbors can join until ${torontoTime(g.closesAt)} to share the $10.00 fee: hold J or open Go to checkout.`;
    } else if (request.kind === "join") {
      const g = await registry.joinGroup(request.groupId, this.name, now);
      if (!g.ok) return { ok: false, message: g.reason === "full" ? "That group delivery is full: it has 10 neighbors. Choose another, or deliver alone." : "That group delivery has closed. Choose another, or deliver alone." };
      delivery = { kind: "group", groupId: request.groupId, closesAt: g.closesAt };
      members = g.members;
      fee = memberShare(g.index, g.members);
      notice = `${this.name} joined a group delivery: ${g.members} of 10 neighbors now share the $10.00 fee.`;
    }
    const totals = orderTotals(this.state.cart, catalog, fee);
    const order: Order = { id: `VM-${crypto.randomUUID().slice(0, 6).toUpperCase()}`, placedAt: now, lines: this.#cartView(catalog).lines, ...totals, delivery, deliveryFeeCents: fee, payment };
    const kept = [order, ...(this.state.orders ?? [])].filter((o) => now - o.placedAt < ORDER_RETENTION_MS).slice(0, MAX_ORDERS_KEPT);
    this.setState({ ...this.state, cart: [], pending: null, orders: kept, lastActiveAt: now });
    this.#broadcast(this.#stateMessage());
    const paid = payment === "on_delivery" ? "paid when it arrives" : "paid with the demo card";
    const how = delivery.kind === "alone" ? "delivered to you alone" : `in a group delivery that takes neighbors until ${torontoTime(delivery.closesAt)}; your delivery share is ${formatDollars(fee)} now and gets smaller as neighbors join`;
    const spoken = `Thank you. Order ${order.id.split("").join(" ")} is placed: ${totals.itemCount} item${totals.itemCount === 1 ? "" : "s"}, ${formatDollars(order.totalCents)} with tax, ${how}, ${paid}. It will be delivered ${DELIVERY_TIME_TEXT}.`;
    return { ok: true, view: { ...order, currentFeeCents: fee, currentTaxCents: order.taxCents, currentTotalCents: order.totalCents, groupMembers: members, groupOpen: delivery.kind === "group", onItsWay: true }, spoken, notice };
  }

  async #checkout(connection: Connection, request: DeliveryRequest, payment: Payment): Promise<void> {
    const placed = await this.#placeOrder(request, payment);
    if (!placed.ok) {
      this.#send(connection, { type: "vm_refused", reason: "order_refused", message: placed.message });
      return;
    }
    this.#send(connection, { type: "vm_order", order: placed.view, spoken: placed.spoken, notice: placed.notice });
  }

  /** "Your orders": group shares are read now, so a neighbor joining or leaving shows at once. */
  async #orderViews(): Promise<OrderView[]> {
    const orders = (this.state.orders ?? []).filter((o) => Date.now() - o.placedAt < ORDER_RETENTION_MS);
    const ids = orders.flatMap((o) => (o.delivery.kind === "group" ? [o.delivery.groupId] : []));
    const shares = ids.length ? await this.env.Registry.getByName("main").groupShares(ids, this.name, Date.now()) : {};
    return orders.map((o) => {
      const g = o.delivery.kind === "group" ? shares[o.delivery.groupId] : undefined;
      const fee = g?.shareCents ?? o.deliveryFeeCents;
      const now = totalWithDelivery(o.itemsCents, fee);
      return { ...o, taxCents: o.taxCents ?? 0, currentFeeCents: fee, currentTaxCents: now.taxCents, currentTotalCents: now.totalCents, groupMembers: g?.members ?? null, groupOpen: g?.open ?? false, onItsWay: torontoDay(o.placedAt) === torontoDay(Date.now()) };
    });
  }

  async #sendOrders(connection: Connection): Promise<void> {
    this.#send(connection, { type: "vm_orders", orders: await this.#orderViews() });
  }

  async #sendGroups(connection: Connection): Promise<void> {
    const groups = await this.env.Registry.getByName("main").openGroups(Date.now());
    this.#send(connection, { type: "vm_groups", groups });
  }

  /** Leaving a group before it closes: this order gets its own $10.00 delivery (Requirement 9.4). */
  async #leaveGroup(connection: Connection, orderId: string): Promise<void> {
    const order = (this.state.orders ?? []).find((o) => o.id === orderId);
    if (!order || order.delivery.kind !== "group") return;
    const left = await this.env.Registry.getByName("main").leaveGroup(order.delivery.groupId, this.name, Date.now());
    if (!left) {
      this.#send(connection, { type: "vm_status", text: "That group delivery has already closed, so your order stays in it." });
      return;
    }
    const alone: Order = { ...order, delivery: { kind: "alone" }, deliveryFeeCents: DELIVERY_FEE_CENTS, ...totalWithDelivery(order.itemsCents, DELIVERY_FEE_CENTS) };
    this.setState({ ...this.state, orders: (this.state.orders ?? []).map((o) => (o.id === orderId ? alone : o)) });
    this.#send(connection, { type: "vm_status", text: `You left the group delivery. Order ${orderId} now has its own delivery for $10.00.` });
    await this.#sendOrders(connection);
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
    return { type: "vm_state", cart: this.#cartView(catalog), allergies: this.state.allergies, question: p && catalog ? questionFor(p, catalog, this.state.allergies ?? []) : null };
  }

  #send(connection: Connection, msg: ServerMessage): void {
    connection.send(JSON.stringify(msg));
  }

  #broadcast(msg: ServerMessage): void {
    // Both tabs of one username share one assistant and cart (D45).
    this.broadcast(JSON.stringify(msg));
  }
}

function isCartQuestion(text: string): boolean {
  return /\b(cart|basket)\b/i.test(text) && /\b(what|read|list|how much|total|in my)\b/i.test(text);
}

function cartReadout(state: ShopperState, catalog: Catalog): string {
  if (state.cart.length === 0) return "Your cart is empty.";
  const lines = state.cart.map((l) => `${l.quantity} of ${catalog.get(l.productId)?.name ?? "an unknown product"}`);
  return `You have ${lines.join(", ")}. ${cartStatusLine(state.cart, catalog)}`;
}
