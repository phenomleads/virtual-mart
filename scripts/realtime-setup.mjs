#!/usr/bin/env node
// One-time RealtimeKit setup for the Block party rooms (task 9.1, PRD01 D90). Idempotent: finds the
// app, preset and meeting by name and creates only what is missing. Prints the ids for wrangler.jsonc.
// Usage: set -a; . ./.env.local; set +a; node scripts/realtime-setup.mjs
// API: /accounts/{account}/realtime/kit/apps, /{app}/presets, /{app}/meetings (developers.cloudflare.com/api).
const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
if (!account || !token) {
  console.error("Load .env.local first (CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN).");
  process.exit(2);
}
const APP_NAME = "virtual-mart";
const PRESET_NAME = "vm_voice_chat";
const base = `https://api.cloudflare.com/client/v4/accounts/${account}/realtime/kit`;

async function api(method, path, body) {
  const res = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json();
  if (!res.ok || json.success === false) throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(json.errors ?? json.error ?? json)}`);
  return json.data;
}

const apps = await api("GET", "/apps");
const app = apps.find((a) => a.name === APP_NAME) ?? (await api("POST", "/apps", { name: APP_NAME })).app ?? (await api("GET", "/apps")).find((a) => a.name === APP_NAME);
if (!app?.id) throw new Error("Could not find or create the RealtimeKit app");

// Voice-only preset (spike 03 used the same shape as vm_voice_friend): AUDIO_ROOM, no video, no
// screenshare, no text chat, transcription on (ai/transcription.mdx: permissions.transcription_enabled).
const presets = await api("GET", `/${app.id}/presets`);
if (!presets.some((p) => p.name === PRESET_NAME)) {
  const template = presets.find((p) => p.name === "group_call_participant");
  if (!template) throw new Error("group_call_participant preset not found to copy from");
  const full = await api("GET", `/${app.id}/presets/${template.id}`);
  const { id: _id, created_at: _c, updated_at: _u, ...copy } = full;
  copy.name = PRESET_NAME;
  copy.config = { ...copy.config, view_type: "AUDIO_ROOM", max_video_streams: { mobile: 0, desktop: 0 }, max_screenshare_count: 0 };
  copy.permissions = {
    ...copy.permissions,
    transcription_enabled: true,
    media: { audio: { can_produce: "ALLOWED" }, video: { can_produce: "NOT_ALLOWED" }, screenshare: { can_produce: "NOT_ALLOWED" } },
    chat: { public: { can_send: false, text: false, files: false }, private: { can_send: false, can_receive: false, text: false, files: false } },
  };
  await api("POST", `/${app.id}/presets`, copy);
  console.info(`created preset ${PRESET_NAME}`);
}

const meetings = await api("GET", `/${app.id}/meetings?per_page=100`);
// Four neighborhood rooms, one meeting each (PRD01 D90). The first meeting created in task 9.1 ("Virtual Mart
// chat room") becomes Toronto Downtown, so no live meeting is replaced.
const ROOMS = [
  ["downtown", "Virtual Mart: Toronto Downtown", "Virtual Mart chat room"],
  ["north", "Virtual Mart: Toronto North"],
  ["west", "Virtual Mart: Toronto West"],
  ["east", "Virtual Mart: Toronto East"],
];
const ids = [];
for (const [key, title, oldTitle] of ROOMS) {
  const found = meetings.find((m) => m.title === title || (oldTitle && m.title === oldTitle));
  // oxlint-disable-next-line no-await-in-loop -- four meetings, created once
  const meeting = found ?? (await api("POST", `/${app.id}/meetings`, { title, ai_config: { transcription: { language: "en-US", keywords: ["Virtual Mart"], profanity_filter: false } } }));
  if (!found) console.info(`created meeting ${title}`);
  ids.push(`${key}:${meeting.id}`);
}
console.info(JSON.stringify({ RTK_APP_ID: app.id, RTK_ROOM_MEETINGS: ids.join(","), RTK_PRESET: PRESET_NAME }, null, 2));
