// RealtimeKit REST calls for the block party (Requirement 10, 14) and private room meetings (Phase 3 F1, Requirement 9).
// Endpoints from the Cloudflare API reference:
//   POST {app}/meetings                                     create meeting -> { id }
//   GET  {app}/meetings/{meeting}/active-session            live_participants (404 = no session = 0)
//   POST {app}/meetings/{meeting}/participants              add participant -> { id, token }
//   POST {app}/meetings/{meeting}/participants/{id}/token   refresh token (same participant record)
//   POST {app}/meetings/{meeting}/active-session/kick       { participant_ids }  (the meeting participant id)
// Tokens are JWTs valid 100 days (concepts/participant.mdx), so the room's end is enforced by kicking.
// Each fixed neighborhood room has its own meeting (RTK_ROOM_MEETINGS, PRD01 D90); each private room creator
// has one reusable meeting stored in Registry.user_meetings (Requirement 9.1-9.3).
import { z } from "zod";

export type RoomConfig = { accountId: string; appId: string; meetingId: string; preset: string; apiToken: string };
export type RealtimeAppConfig = { accountId: string; appId: string; preset: string; apiToken: string };

const Envelope = z.object({ success: z.boolean().optional(), data: z.unknown().optional() });
const CreatedMeeting = z.object({ id: z.string().min(1) });
const Participant = z.object({ id: z.string(), token: z.string() });
const Refreshed = z.object({ token: z.string() });
const Session = z.object({ live_participants: z.number(), status: z.string() });

export class RealtimeError extends Error {}

/** The voice meeting of one fixed neighborhood room (PRD01 D90). */
export function meetingFor(env: Env, roomKey: string): string {
  const pair = env.RTK_ROOM_MEETINGS.split(",").find((p) => p.startsWith(`${roomKey}:`));
  if (!pair) throw new RealtimeError(`no meeting for room ${roomKey}`);
  return pair.slice(roomKey.length + 1);
}

export async function appConfig(env: Env): Promise<RealtimeAppConfig> {
  return {
    accountId: env.CF_ACCOUNT_ID,
    appId: env.RTK_APP_ID,
    preset: env.RTK_PRESET,
    apiToken: await env.RTK_API_TOKEN.get(),
  };
}

export async function roomConfig(env: Env, roomKey: string, meetingId?: string): Promise<RoomConfig> {
  return {
    accountId: env.CF_ACCOUNT_ID,
    appId: env.RTK_APP_ID,
    meetingId: meetingId ?? meetingFor(env, roomKey),
    preset: env.RTK_PRESET,
    apiToken: await env.RTK_API_TOKEN.get(),
  };
}

/**
 * Creates a reusable RealtimeKit meeting for a private room creator (Requirement 9.1, 9.4).
 * Single attempt, no retry loop (cost rule COST-5).
 */
export async function createMeeting(
  cfg: Pick<RealtimeAppConfig, "accountId" | "appId" | "apiToken">,
  title: string,
): Promise<string> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${cfg.accountId}/realtime/kit/${cfg.appId}/meetings`;
  const res = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${cfg.apiToken}`, "content-type": "application/json" },
    body: JSON.stringify({
      title,
      ai_config: { transcription: { language: "en-US", keywords: ["Virtual Mart"], profanity_filter: false } },
    }),
    signal: AbortSignal.timeout(8_000),
  });
  const json = Envelope.safeParse(await res.json().catch(() => ({})));
  const parsed = CreatedMeeting.safeParse(json.success ? json.data.data : undefined);
  if (!res.ok || (json.success && json.data.success === false) || !parsed.success) {
    throw new RealtimeError(`createMeeting: HTTP ${res.status}`);
  }
  return parsed.data.id;
}

async function call(cfg: RoomConfig, method: "GET" | "POST", path: string, body?: unknown): Promise<{ status: number; data: unknown }> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${cfg.accountId}/realtime/kit/${cfg.appId}/meetings/${cfg.meetingId}${path}`;
  const res = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${cfg.apiToken}`, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(8_000),
  });
  const json = Envelope.safeParse(await res.json().catch(() => ({})));
  return { status: res.status, data: json.success ? json.data.data : undefined };
}

/** People in the room right now. */
export async function liveParticipants(cfg: RoomConfig): Promise<number> {
  const r = await call(cfg, "GET", "/active-session");
  if (r.status === 404) return 0;
  const s = Session.safeParse(r.data);
  if (r.status !== 200 || !s.success) throw new RealtimeError(`active-session: HTTP ${r.status}`);
  return s.data.status === "LIVE" ? s.data.live_participants : 0;
}

/** Join token for this shopper. Reuses their participant record when it still exists. */
export async function joinToken(cfg: RoomConfig, username: string, participantId: string | null): Promise<{ participantId: string; token: string }> {
  if (participantId) {
    const r = await call(cfg, "POST", `/participants/${participantId}/token`);
    const t = Refreshed.safeParse(r.data);
    if (r.status === 200 && t.success) return { participantId, token: t.data.token };
    if (r.status !== 404) throw new RealtimeError(`refresh token: HTTP ${r.status}`);
  }
  const r = await call(cfg, "POST", "/participants", { name: username, preset_name: cfg.preset, custom_participant_id: username });
  const p = Participant.safeParse(r.data);
  if (!p.success) throw new RealtimeError(`add participant: HTTP ${r.status}`);
  return { participantId: p.data.id, token: p.data.token };
}

const Kicked = z.object({ participants: z.array(z.object({ id: z.string() })).optional() });

/**
 * Removes the shopper from the live session (server cap at the room's end, Requirement 14.5 as changed by
 * Addendum A item 20; also on leaving or changing rooms). Uses the meeting
 * participant id: kicking by custom_participant_ids answers 200 but removes nobody (live test 2026-11-07,
 * .kiro/evidence README). Returns how many were removed (0 when the shopper had already left).
 */
export async function kick(cfg: RoomConfig, participantId: string): Promise<number> {
  const r = await call(cfg, "POST", "/active-session/kick", { participant_ids: [participantId] });
  // 404: no live session or the shopper already left; nothing to remove.
  if (r.status === 404) return 0;
  if (r.status !== 200) throw new RealtimeError(`kick: HTTP ${r.status}`);
  const k = Kicked.safeParse(r.data);
  return k.success ? (k.data.participants?.length ?? 0) : 0;
}
