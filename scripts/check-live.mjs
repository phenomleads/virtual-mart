#!/usr/bin/env node
// After a deploy: confirm the live site serves the build in dist/ (same main bundle name).
// Twice on 2026-11-06 a deploy shipped an older build; this check catches that.
// Usage: node scripts/check-live.mjs [base url]   Exit 0 = live matches, 1 = still old after retries.
import { readFileSync } from "node:fs";

const base = process.argv[2] ?? "https://virtual-mart.phenomleads.workers.dev";
const bundle = (html) => html.match(/assets\/index-[^"]+\.js/)?.[0] ?? null;
const local = bundle(readFileSync("dist/client/index.html", "utf8"));
if (!local) {
  console.error("No main bundle found in dist/client/index.html. Run vite build first.");
  process.exit(2);
}

const MAX_ATTEMPTS = 8;
const WAIT_MS = 5_000;
for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
  const html = await (await fetch(`${base}/login?check=${Date.now()}`)).text();
  const live = bundle(html);
  if (live === local) {
    process.stdout.write(`Live site serves the current build (${local}).\n`);
    process.exit(0);
  }
  process.stdout.write(`Attempt ${attempt}/${MAX_ATTEMPTS}: live ${live}, local ${local}. Waiting...\n`);
  await new Promise((r) => setTimeout(r, WAIT_MS));
}
console.error("The live site still serves an older build. Run the deploy again.");
process.exit(1);
