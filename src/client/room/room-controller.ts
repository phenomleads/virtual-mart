// RoomController: the block party of the shopper's neighborhood room in the browser (Requirement 10, 14,
// Addendum A). Built on the official RealtimeKit Core SDK; only the official rtk-participants-audio
// component is used, for playback (the Core SDK does not play remote audio, spike 03). Rules:
// - Hold J: your mic is on AND you hear the room. J released: mic off AND you hear nothing (D39).
// - Hearing gate: each remote participant's audio track is enabled only while J is held.
// - Mic changes go through MicQueue (one SDK call at a time).
// - Joins and leaves appear in the chat log as text; they are never spoken (Q26).
// - Caps: leave after 10 minutes without J (the room place is kept; J joins again), when the room's hour
//   ends, and when the page closes. The server also removes the shopper when the hour ends
//   (ShopperAgent.endRoomVisit).
// - Shared room log: each page sends only its own finished lines to the server (onOwnLine); on joining,
//   the page loads the room's log from the server and merges it with what it heard (loadLog).
import RealtimeKitClient from "@cloudflare/realtimekit";
import { defineCustomElements } from "@cloudflare/realtimekit-ui/loader";
import type { MyRoom, RoomLine } from "../../shared/rooms";
import { TimerRegistry } from "../../shared/timers";
import { api } from "../api";
import { CHOSEN_MIC_MISSING_TEXT, chooseMic, chosenMic } from "../audio/mic-device";
import { MicQueue } from "./mic-queue";

export const ROOM_IDLE_MS = 10 * 60 * 1000;
/** Leave RealtimeKit shortly after J release so the mic stops and voice minutes stop accruing. */
export const ROOM_AFTER_RELEASE_MS = 2_000;
const MAX_LOG_LINES = 120;
/** A server removal this close to the room's end is the end-of-hour removal. */
const END_GRACE_MS = 30_000;

type Meeting = Awaited<ReturnType<typeof RealtimeKitClient.init>>;
type RemoteParticipant = ReturnType<Meeting["participants"]["joined"]["toArray"]>[number];

export type RoomStatus = "out" | "joining" | "in";
export type RoomLogLine = { id: string; at: number; kind: "said" | "joined" | "left" | "note"; who: string; text: string };
export type RoomSnapshot = { status: RoomStatus; talking: boolean; people: { name: string; talking: boolean }[]; log: RoomLogLine[] };

export type RoomEvents = {
  /** A cap or the server ended the visit; the store speaks and shows this (Requirement 14.6, 14.7). */
  onLeftByCap: (message: string) => void;
  onProblem: (message: string) => void;
  /** A finished line this shopper said, for the shared room log on the server. */
  onOwnLine: (text: string) => void;
  /** Someone joined, left or checked out: the room's member list may have changed. */
  onRoomChanged: () => void;
  /** Post-release leave finished and WebRTC released the microphone (Option 2B). */
  onAfterReleaseLeave?: () => void;
};

let audioElementsDefined = false;
const sameLine = (who: string, text: string) => `${who}\n${text}`;

export class RoomController {
  /** RealtimeKit Self exposes getAudioDevices() and setDevice(device) (index.d.ts:3635-3639). */
  readonly canChooseMic = true;
  #snap: RoomSnapshot = { status: "out", talking: false, people: [], log: [] };
  readonly #listeners = new Set<() => void>();
  readonly #timers = new TimerRegistry();
  readonly #events: RoomEvents;
  readonly #username: string;
  #meeting: Meeting | null = null;
  #audio: (HTMLElement & { meeting?: Meeting }) | null = null;
  #holding = false;
  #disposed = false;
  #mic: MicQueue | null = null;
  /** The chosen mic deviceId already applied to this meeting (`undefined` = SDK default not changed). */
  #appliedMicId: string | null | undefined = undefined;
  #lineSeq = 0;
  /** Bumped by each join and each leave; a join that sees a newer value stops. */
  #joinGen = 0;
  /** Server visit sequence for the active RealtimeKit token, so stale roomLeave calls never kick a newer join. */
  #visit: number | undefined = undefined;
  /** The room whose voice chat this page is in. */
  #room: MyRoom | null = null;

  constructor(username: string, events: RoomEvents) {
    this.#username = username;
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

  /** Joins the voice chat of the shopper's room (Requirement 10.11). Safe to call again while joining or in. */
  async join(): Promise<boolean> {
    if (this.#snap.status !== "out") return this.#snap.status === "in";
    // A leave() while this join waits (tab hidden, paused, page left) bumps the generation; the join then
    // leaves the meeting itself, so no participant stays connected and billed (cost-auditor, 2026-11-09).
    const gen = ++this.#joinGen;
    const cancelled = () => gen !== this.#joinGen;
    this.#update({ status: "joining" });
    const res = await api.roomToken();
    if (cancelled()) {
      if (res.ok) void api.roomLeave(res.visit);
      return false;
    }
    if (!res.ok) {
      this.#update({ status: "out" });
      this.#events.onProblem(res.message); // no room, hourly limit, or unavailable (10.12)
      return false;
    }
    const visit = res.visit;
    let meeting: Meeting | null = null;
    let joined = false;
    try {
      meeting = await RealtimeKitClient.init({ authToken: res.token, defaults: { audio: false, video: false } });
      if (cancelled()) {
        void api.roomLeave(visit);
        return false;
      }
      await meeting.join();
      joined = true;
      if (cancelled()) {
        void api.roomLeave(visit);
        await meeting.leave().catch(() => undefined);
        return false;
      }
      const m = meeting;
      this.#meeting = m;
      this.#visit = visit;
      this.#room = res.room;
      this.#wire(m);
      this.#mountAudio(m);
      this.#mic = new MicQueue(
        {
          isOn: () => m.self.audioEnabled,
          enable: async () => {
            const id = chosenMic();
            // Only query devices and call setDevice when the shopper chose a non-default mic or changed it;
            // calling setDevice on every J press triggers an unnecessary getUserMedia cycle.
            if (id !== this.#appliedMicId && (id !== null || this.#appliedMicId !== undefined)) {
              try {
                const devices = await m.self.getAudioDevices();
                if (id) {
                  const found = devices.find((d) => d.deviceId === id);
                  if (found) {
                    await m.self.setDevice(found);
                    this.#appliedMicId = id;
                  } else {
                    chooseMic(null);
                    const fallback = devices.find((d) => d.deviceId === "default") ?? devices[0];
                    if (fallback) await m.self.setDevice(fallback);
                    this.#appliedMicId = null;
                    this.#events.onProblem(CHOSEN_MIC_MISSING_TEXT);
                  }
                } else {
                  const defaultDev = devices.find((d) => d.deviceId === "default") ?? devices[0];
                  if (defaultDev) await m.self.setDevice(defaultDev);
                  this.#appliedMicId = null;
                }
              } catch {
                if (id) {
                  chooseMic(null);
                  this.#appliedMicId = null;
                  this.#events.onProblem(CHOSEN_MIC_MISSING_TEXT);
                }
              }
            }
            await m.self.enableAudio();
          },
          disable: () => m.self.disableAudio(),
        },
        () => this.#holding,
        (err) => this.#events.onProblem(`The block party microphone had a problem: ${String(err)}. Hold J to try again.`),
      );
      this.#setHearing(false);
      this.#update({ status: "in" });
      this.#renderPeople();
      this.#note(`You joined the ${res.room.name} block party.`);
      // cost-cap: one-shot at the room's end (at most 1 hour); cleared in leave(). Silent: the store page
      // says that the room's hour ended (StoreSession room-end timer).
      this.#timers.once("room-end", Math.max(0, res.room.endsAt - Date.now()), () => void this.leave());
      this.#resetIdle();
      return true;
    } catch (err) {
      const wasCancelled = cancelled();
      void api.roomLeave(visit);
      // Joined, then something after it failed: leave, so the session does not stay connected.
      if (meeting && this.#meeting === meeting) await this.leave();
      else if (joined && meeting) await meeting.leave().catch(() => undefined);
      if (wasCancelled) return false;
      this.#update({ status: "out" });
      this.#events.onProblem(`Could not join the block party: ${String(err)}. Hold J to try again.`);
      return false;
    }
  }

  /** Cancel the post-release leave timer when J is pressed again before it fires. */
  cancelPendingLeave(): void {
    this.#timers.clear("room-release-leave");
  }

  /** J held and the "block party enabled" cue has finished: mic on and hear the room. */
  hold(): void {
    if (!this.#meeting) return;
    this.#holding = true;
    this.#timers.clear("room-idle");
    this.#timers.clear("room-release-leave");
    this.#setHearing(true);
    this.#update({ talking: true });
    void this.#syncMic();
  }

  /** J released: mic off and hear nothing, then leave RealtimeKit shortly after so the mic releases cleanly. */
  release(): void {
    if (!this.#holding) return;
    this.#holding = false;
    this.#setHearing(false);
    this.#update({ talking: false });
    void this.#syncMic();
    if (this.#meeting) {
      this.#resetIdle();
      // cost-cap: ROOM_AFTER_RELEASE_MS (2 s), one-shot; leaves RealtimeKit after J release so the mic
      // track stops, voice minutes stop accruing, and post-leave cues speak once WebRTC releases CoreAudio.
      // Cleared in cancelPendingLeave(), hold() and leave().
      this.#timers.once("room-release-leave", ROOM_AFTER_RELEASE_MS, () => {
        void this.leave().then(() => {
          if (!this.#disposed && !this.#holding) this.#events.onAfterReleaseLeave?.();
          return undefined;
        });
      });
    }
  }

  /** Leaves the voice chat. `capMessage` is set when a cap ended the visit (spoken and shown by the store). */
  async leave(capMessage?: string): Promise<void> {
    this.#timers.clearAll();
    this.#joinGen += 1; // a join still waiting gives up and leaves the meeting itself
    if (this.#snap.status === "joining") this.#update({ status: "out" });
    const meeting = this.#meeting;
    const visit = this.#visit;
    this.#meeting = null;
    this.#visit = undefined;
    this.#room = null;
    this.#holding = false;
    this.#mic = null;
    this.#appliedMicId = undefined;
    if (this.#audio) {
      this.#audio.remove();
      this.#audio = null;
    }
    if (!meeting) return;
    this.#update({ status: "out", talking: false, people: [] });
    // Fire keepalive server leave before awaiting WebRTC teardown so tab close (pagehide) still kicks on the server.
    void api.roomLeave(visit);
    try {
      await meeting.leave();
    } catch {
      // Already disconnected; nothing else to release.
    }
    if (capMessage) {
      this.#note(capMessage);
      this.#events.onLeftByCap(capMessage);
    }
  }

  /** Tells everyone at the block party about a checkout in the room (no-op when not in the voice chat). */
  async notify(text: string): Promise<void> {
    const meeting = this.#meeting;
    if (!meeting) return;
    try {
      await meeting.participants.broadcastMessage("vm_room", { text });
    } catch {
      // A missed notice is not an error for the shopper: the room's member list shows the order too.
    }
  }

  /**
   * Merges the room's log from the server with the lines this page heard. Server lines are the record;
   * a line heard here but not on the server yet (sent a moment ago) is kept. Notes stay. Sorted by time.
   */
  loadLog(lines: readonly RoomLine[]): void {
    const server = new Set(lines.map((l) => sameLine(l.who, l.text)));
    const kept = this.#snap.log.filter((l) => l.kind !== "said" || !server.has(sameLine(l.who, l.text)));
    const fromServer: RoomLogLine[] = lines.map((l) => ({ id: this.#nextId(), at: l.at, kind: "said", who: l.who, text: l.text }));
    this.#update({ log: [...kept, ...fromServer].toSorted((a, b) => a.at - b.at).slice(-MAX_LOG_LINES) });
  }

  /** The shopper's room changed (left, hour ended, or another room): the old room's lines go. */
  clearLog(): void {
    this.#update({ log: [] });
  }

  dispose(): void {
    this.#disposed = true;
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
      this.#events.onRoomChanged();
    });
    joined.on("participantLeft", (p: RemoteParticipant) => {
      this.#line("left", p.name, `${p.name} left the block party.`);
      this.#renderPeople();
      this.#events.onRoomChanged();
    });
    joined.on("audioUpdate", (p: RemoteParticipant) => {
      this.#gate(p);
      this.#renderPeople();
    });
    // Checkout notices: sent by the shopper's own page; everyone in the room, including the sender,
    // receives them once (realtimekit/collaboration/message-broadcast.mdx).
    meeting.participants.on("broadcastedMessage", ({ type, payload }: { type: string; payload: Record<string, unknown> }) => {
      if (type !== "vm_room" || typeof payload.text !== "string") return;
      this.#note(payload.text.slice(0, 300));
      this.#events.onRoomChanged();
    });
    // Final transcript lines from RealtimeKit transcription (Requirement 10.9). Every page hears every line;
    // only the speaker's own page sends it to the server, which tags it with the speaker's username.
    meeting.ai.on("transcript", (t) => {
      const text = t.transcript.trim();
      if (t.isPartialTranscript || !text) return;
      this.#line("said", t.name, text);
      if (t.customParticipantId === this.#username) this.#events.onOwnLine(text.slice(0, 300));
    });
    meeting.self.on("roomLeft", ({ state }: { state: string }) => {
      if (this.#meeting !== meeting) return; // we left ourselves
      const room = this.#room;
      // Removed by the server at the room's end: the store page says so itself (room-end timer).
      if (state === "kicked" && room && Date.now() >= room.endsAt - END_GRACE_MS) return void this.leave();
      const message = state === "kicked" ? "You left the block party voice chat because you left your room on the dashboard." : "You are no longer in the block party. Hold J to join again.";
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
    // cost-cap: ROOM_IDLE_MS, one-shot; replaced on each J release, cleared in leave()
    this.#timers.once("room-idle", ROOM_IDLE_MS, () => void this.leave("You left the block party voice chat after 10 minutes without holding J. You are still in your room: hold J to join again."));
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

  #nextId(): string {
    this.#lineSeq += 1;
    return `l${this.#lineSeq}`;
  }

  #line(kind: RoomLogLine["kind"], who: string, text: string): void {
    this.#update({ log: [...this.#snap.log, { id: this.#nextId(), at: Date.now(), kind, who, text }].slice(-MAX_LOG_LINES) });
  }

  #update(patch: Partial<RoomSnapshot>): void {
    this.#snap = { ...this.#snap, ...patch };
    for (const fn of this.#listeners) fn();
  }
}
