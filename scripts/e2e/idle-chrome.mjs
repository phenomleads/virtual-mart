#!/usr/bin/env node
// Task 11.2 (D37), real browser version: sign in with Chrome, pass setup, open the store, then leave the tab
// idle and visible. Afterwards read Durable Object duration with scripts/do-duration.mjs. The socket-only
// script idle-connection.mjs does not do what a real tab does (setup, reconnects, the opening message).
// Usage: SITE_PASSWORD=... node scripts/e2e/idle-chrome.mjs <username> [minutes] [voice.wav]
import { launchChrome, logger, openStore } from "./chrome-session.mjs";

const [user, minutesArg, wav] = process.argv.slice(2);
if (!user || !process.env.SITE_PASSWORD) {
  console.error("Usage: SITE_PASSWORD=... node scripts/e2e/idle-chrome.mjs <username> [minutes] [voice.wav]");
  process.exit(2);
}
const minutes = Number(minutesArg ?? 65);
const log = logger();
const browser = await launchChrome(wav);
try {
  const page = await browser.newPage();
  page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && log(`console ${m.type()}: ${m.text().slice(0, 200)}`));
  page.on("websocket", (ws) => {
    log(`socket open ${ws.url().replace(/\?.*/, "")}`);
    ws.on("close", () => log("socket closed"));
  });
  await openStore(page, user, process.env.SITE_PASSWORD, log);
  log(`idle for ${minutes} min (tab ${await page.evaluate(() => document.visibilityState)})`);
  await page.waitForTimeout(minutes * 60_000);
  const status = (await page.locator("body").innerText()).split("\n").find((l) => /Ready|Connected|Not connected|hour|paused/.test(l));
  log(`done; status line: ${status ?? "(none)"}`);
} finally {
  await browser.close();
  log("browser closed");
}
