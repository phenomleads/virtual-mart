#!/usr/bin/env node
// Post-deploy check (cost-guard skill post-deploy-check, ADR001 rule 5): how long Durable Objects stayed
// awake, per hour and per object, from the GraphQL Analytics API dataset durableObjectsPeriodicGroups.
// Usage: set -a; . ./.env.local; set +a; node scripts/do-duration.mjs <from ISO> <to ISO>
const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
const [from, to] = process.argv.slice(2);
if (!account || !token || !from || !to) {
  console.error("Usage: node scripts/do-duration.mjs <from ISO> <to ISO>  (with .env.local loaded)");
  process.exit(2);
}
const query = `query ($account: string!, $from: Time!, $to: Time!) {
  viewer { accounts(filter: { accountTag: $account }) {
    durableObjectsPeriodicGroups(limit: 1000, filter: { datetimeMinute_geq: $from, datetimeMinute_lt: $to }) {
      dimensions { datetimeHour objectId namespaceId }
      sum { activeTime duration cpuTime }
    }
  } }
}`;
const res = await fetch("https://api.cloudflare.com/client/v4/graphql", {
  method: "POST",
  headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  body: JSON.stringify({ query, variables: { account, from, to } }),
});
const json = await res.json();
if (json.errors?.length) {
  console.error(JSON.stringify(json.errors));
  process.exit(1);
}
const rows = json.data.viewer.accounts[0]?.durableObjectsPeriodicGroups ?? [];
const byObject = new Map();
for (const r of rows) {
  const k = r.dimensions.objectId;
  const o = byObject.get(k) ?? { objectId: k, namespaceId: r.dimensions.namespaceId, hours: new Set(), activeTimeS: 0, durationGbS: 0, cpuMs: 0 };
  o.hours.add(r.dimensions.datetimeHour);
  o.activeTimeS += r.sum.activeTime / 1e6; // microseconds
  o.durationGbS += r.sum.duration;
  o.cpuMs += r.sum.cpuTime / 1e3;
  byObject.set(k, o);
}
const list = [...byObject.values()].toSorted((a, b) => b.durationGbS - a.durationGbS);
for (const o of list) console.info(`${o.objectId.slice(0, 12)}…  ns ${o.namespaceId.slice(0, 8)}  active ${o.activeTimeS.toFixed(1)} s  duration ${o.durationGbS.toFixed(2)} GB-s  cpu ${o.cpuMs.toFixed(0)} ms  hours ${[...o.hours].length}`);
const total = list.reduce((s, o) => s + o.durationGbS, 0);
console.info(`total ${total.toFixed(2)} GB-s across ${list.length} objects (paid plan includes 400,000 GB-s a month)`);
