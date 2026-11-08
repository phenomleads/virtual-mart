// RoomController: the block party in the browser (Requirement 10, 14). Built on the official RealtimeKit Core
// SDK; only the official rtk-participants-audio component is used, for playback (the Core SDK does not play
// remote audio, spike 03). Rules:
// - Hold J: your mic is on AND you hear the room. J released: mic off AND you hear nothing (D39).
// - Hearing gate: each remote participant's audio track is enabled only while J is held.
// - Mic changes go through MicQueue (one SDK call at a time).
// - Joins and leaves appear in the chat log as text; they are never spoken (Q26).
// - Caps: leave after 10 minutes without J, after 20 minutes in the room, and when the page closes. The
//   server also removes the shopper after 20 minutes (ShopperAgent.endRoomVisit).
import RealtimeKitClient from "@cloudflare/realtimekit";
import { defineCustomElements } from "@cloudflare/realtimekit-ui/loader";
import { TimerRegistry } from "../../shared/timers";
import { api } from "../api";
import { MicQueue } from "./mic-queue";

export const ROOM_IDLE_MS = 10 * 60 * 1000;
export const ROOM_MAX_MS = 20 * 60 * 1000;
const MAX_LOG_LINES = 60;

type Meeting = Awaited<ReturnType<typeof RealtimeKitClient.init>>;
type RemoteParticipant = ReturnType<Meeting["participants"]["joined"]["toArray"]>[number];

export type RoomStatus = "out" | "joining" | "in";
export type RoomLogLine = { id: string; kind: "said" | "joined" | "left" | "note"; who: string; text: string };
export type RoomSnapshot = { status: RoomStatus; talking: boolean; people: { name: string; talking: boolean }[]; log: RoomLogLine[] };

export type RoomEvents = {
  /** A cap or the server ended the visit; the store speaks and shows this (Requirement 14.6, 14.7). */
  onLeftByCap: (message: string) => void;
  onProblem: (message: string) => void;
};

let audioElementsDefined = false;

export class RoomController {
  #snap: RoomSnapshot = { status: "out", talking: false, people: [], log: [] };
  readonly #listeners = new Set<() => void>();
  readonly #timers = new TimerRegistry();
  readonly #events: RoomEvents;
  #meeting: Meeting | null = null;
  #audio: (HTMLElement & { meeting?: Meeting }) | null = null;
  #holding = false;
  #mic: MicQueue | null = null;
  #lineSeq = 0;

  constructor(events: RoomEvents) {
    this.#events = events;
  }

  subscribe = (fn: () => void): (() => void) => {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  };
  getSnapshot = (): RoomSnapshot => this.#snap;

  get isIn(): boolean {
    return this.#snap.status === "in";
  }

  /** Joins the default room (Requirement 10.11). Safe to call again while joining or in. */
  async join(): Promise<boolean> {
    if (this.#snap.status !== "out") return this.#snap.status === "in";
    this.#update({ status: "joining" });
    const res = await api.roomToken();
    if (!res.ok) {
      this.#update({ status: "out" });
      this.#events.onProblem(res.message); // full room, hourly limit, or unavailable (10.12)
      return false;
    }
    try {
      const meeting = await RealtimeKitClient.init({ authToken: res.token, defaults: { audio: false, video: false } });
      await meeting.join();
      this.#meeting = meeting;
      this.#wire(meeting);
      this.#mountAudio(meeting);
      this.#mic = new MicQueue(
        { isOn: () => meeting.self.audioEnabled, enable: () => meeting.self.enableAudio(), disable: () => meeting.self.disableAudio() },
        () => this.#holding,
        (err) => this.#events.onProblem(`The block party microphone had a problem: ${String(err)}. Hold J to try again.`),
      );
      this.#setHearing(false);
      this.#update({ status: "in" });
      this.#renderPeople();
      this.#note("You joined the block party.");
      this.#timers.once("room-max", ROOM_MAX_MS, () => void this.leave("You left the block party after 20 minutes. Hold J to join again."));
      this.#resetIdle();
      return true;
    } catch (err) {
      this.#update({ status: "out" });
      void api.roomLeave();
      this.#events.onProblem(`Could not join the block party: ${String(err)}. Hold J to try again.`);
      return false;
    }
  }

  /** J held and the "block party enabled" cue has finished: mic on and hear the room. */
  hold(): void {
    if (!this.#meeting) return;
    this.#holding = true;
    this.#timers.clear("room-idle");
    this.#setHearing(true);
    this.#update({ talking: true });
    void this.#syncMic();
  }

  /** J released: mic off and hear nothing. */
  release(): void {
    if (!this.#holding) return;
    this.#holding = false;
    this.#setHearing(false);
    this.#update({ talking: false });
    void this.#syncMic();
    if (this.#meeting) this.#resetIdle();
  }

  /** Leaves the room. `capMessage` is set when a cap ended the visit (spoken and shown by the store). */
  async leave(capMessage?: string): Promise<void> {
    this.#timers.clearAll();
    const meeting = this.#meeting;
    this.#meeting = null;
    this.#holding = false;
    this.#mic = null;
    if (this.#audio) {
      this.#audio.remove();
      this.#audio = null;
    }
    if (!meeting) return;
    this.#update({ status: "out", talking: false, people: [] });
    try {
      await meeting.leave();
    } catch {
      // Already disconnected; nothing else to release.
    }
    void api.roomLeave();
    if (capMessage) {
      this.#note(capMessage);
      this.#events.onLeftByCap(capMessage);
    }
  }

  /** Tells everyone at the block party about a group delivery (no-op when not in the room). */
  async notify(text: string): Promise<void> {
    const meeting = this.#meeting;
    if (!meeting) return;
    try {
      await meeting.participants.broadcastMessage("vm_group", { text });
    } catch {
      // A missed notice is not an error for the shopper: the group is still listed on the Checkout screen.
    }
  }

  dispose(): void {
    void this.leave();
    this.#listeners.clear();
  }

  async #syncMic(): Promise<void> {
    await this.#mic?.sync();
    this.#renderPeople();
  }

  #wire(meeting: Meeting): void {
    const joined = meeting.participants.joined;
    joined.on("participantJoined", (p: RemoteParticipant) => {
      this.#gate(p);
      this.#line("joined", p.name, `${p.name} joined the block party.`);
      this.#renderPeople();
    });
    joined.on("participantLeft", (p: RemoteParticipant) => {
      this.#line("left", p.name, `${p.name} left the block party.`);
      this.#renderPeople();
    });
    joined.on("audioUpdate", (p: RemoteParticipant) => {
      this.#gate(p);
      this.#renderPeople();
    });
    // Group delivery notices (Requirement 9.3): sent by the shopper's own page; everyone in the room, including
    // the sender, receives them once (realtimekit/collaboration/message-broadcast.mdx).
    meeting.participants.on("broadcastedMessage", ({ type, payload }: { type: string; payload: Record<string, unknown> }) => {
      if (type === "vm_group" && typeof payload.text === "string") this.#note(payload.text.slice(0, 300));
    });
    // Final transcript lines from RealtimeKit transcription (Requirement 10.9); kept in this page only.
    meeting.ai.on("transcript", (t) => {
      if (t.isPartialTranscript || !t.transcript.trim()) return;
      this.#line("said", t.name, t.transcript.trim());
    });
    meeting.self.on("roomLeft", ({ state }: { state: string }) => {
      if (this.#meeting !== meeting) return; // we left ourselves
      const message = state === "kicked" ? "You left the block party after 20 minutes. Hold J to join again." : "You are no longer in the block party. Hold J to join again.";
      void this.leave(message);
    });
  }

  #mountAudio(meeting: Meeting): void {
    if (!audioElementsDefined) {
      defineCustomElements();
      audioElementsDefined = true;
    }
    const el = document.createElement("rtk-participants-audio") as HTMLElement & { meeting?: Meeting };
    el.hidden = true;
    el.meeting = meeting;
    document.body.append(el);
    this.#audio = el;
  }

  /** A disabled remote track plays silence whatever plays it (MediaStreamTrack.enabled). */
  #gate(p: RemoteParticipant): void {
    if (p.audioTrack) p.audioTrack.enabled = this.#holding;
  }

  #setHearing(on: boolean): void {
    for (const p of this.#meeting?.participants.joined.toArray() ?? []) if (p.audioTrack) p.audioTrack.enabled = on;
  }

  #resetIdle(): void {
    this.#timers.once("room-idle", ROOM_IDLE_MS, () => void this.leave("You left the block party after 10 minutes without holding J. Hold J to join again."));
  }

  #renderPeople(): void {
    const m = this.#meeting;
    if (!m) return;
    const others = m.participants.joined.toArray().map((p: RemoteParticipant) => ({ name: p.name, talking: p.audioEnabled }));
    this.#update({ people: [{ name: `${m.self.name} (you)`, talking: m.self.audioEnabled }, ...others] });
  }

  #note(text: string): void {
    this.#line("note", "", text);
  }

  #line(kind: RoomLogLine["kind"], who: string, text: string): void {
    this.#lineSeq += 1;
    this.#update({ log: [...this.#snap.log, { id: `l${this.#lineSeq}`, kind, who, text }].slice(-MAX_LOG_LINES) });
  }

  #update(patch: Partial<RoomSnapshot>): void {
    this.#snap = { ...this.#snap, ...patch };
    for (const fn of this.#listeners) fn();
  }
}
