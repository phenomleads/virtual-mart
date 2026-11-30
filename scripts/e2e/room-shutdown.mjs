#!/usr/bin/env node
// Shutdown test (D37, no bill shocks): a shopper joins the Block party with the blue microphone, talks
// 3 seconds, stops, then leaves the page in one of these ways. Afterwards the RealtimeKit sessions API and
// Durable Object analytics show whether everything stopped billing.
//   close   - closes the tab normally (pagehide)
//   crash   - crashes the whole browser (no pagehide, no goodbye)
//   idle    - keeps the tab open and untouched (browser should leave the room after 10 minutes)
//   frozen  - freezes the page (headless Chrome kept running its timers, so this did not test the server)
//   nocaps  - the page's long timers (9 minutes or more) never fire, like a broken or hacked page; only the
//             server's alarm at the end of the room's hour can remove it from the block party
// The shopper enters or starts ROOM (default Downtown Toronto (M5V)) first; the block party belongs to a room.
// Usage: SITE_PASSWORD=... [ROOM="Downtown Toronto (M5V)"] node scripts/e2e/room-shutdown.mjs <username> <close|crash|idle|frozen|nocaps> <voice.wav> [minutes]
import { launchChrome, logger, openStore } from "./chrome-session.mjs";

const [user, mode, wav, minutesArg] = process.argv.slice(2);
if (!user || !["close", "crash", "idle", "frozen", "nocaps"].includes(mode) || !wav || !process.env.SITE_PASSWORD) {
  console.error("Usage: SITE_PASSWORD=... node scripts/e2e/room-shutdown.mjs <username> <close|crash|idle|frozen|nocaps> <voice.wav> [minutes]");
  process.exit(2);
}
const log = logger();
const browser = await launchChrome(wav);
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript((runMode) => {
  speechSynthesis.speak = () => {};
  if (runMode === "idle" || runMode === "nocaps") {
    const real = window.setTimeout.bind(window);
    // Suppress the 2 s post-release leave timer in idle/nocaps modes so the 10-min idle cap or server hour-end kick is tested.
    window.setTimeout = ((fn, ms, ...args) => {
      const delay = Number(ms);
      if (delay === 2_000) return 0;
      if (runMode === "nocaps" && delay >= 9 * 60_000) return 0;
      return real(fn, ms, ...args);
    });
  }
}, mode);
// The block party belongs to a neighborhood room (Addendum A): enter or start one first.
await openStore(page, user, process.env.SITE_PASSWORD, log, process.env.ROOM ?? "Downtown Toronto (M5V)");
const blue = page.getByRole("button", { name: "Talk at the block party" });
await blue.click();
await page
  .locator("p", { hasText: /You are talking and listening/ })
  .waitFor({ timeout: 30_000 })
  .catch(async (err) => {
    log(`problem shown: ${await page.locator(".problem-box").innerText().catch(() => "(none)")}`);
    throw err;
  });
log("joined the block party and talking");
await page.waitForTimeout(3_000);
await blue.click();
log("stopped talking (still in the room)");

if (mode === "close") {
  await page.close({ runBeforeUnload: true });
  log("tab closed");
  await browser.close();
} else if (mode === "crash") {
  const cdp = await browser.newBrowserCDPSession();
  await cdp.send("Browser.crash").catch(() => {});
  log("browser crashed (no pagehide)");
} else {
  if (mode === "frozen") {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Page.setWebLifecycleState", { state: "frozen" });
    log("page frozen: its timers no longer run");
  }
  const minutes = Number(minutesArg ?? (mode === "idle" ? 12 : 23));
  for (let m = 1; m <= minutes; m++) {
    await new Promise((r) => setTimeout(r, 60_000));
    if (mode === "idle") log(`minute ${m}: ${(await page.locator("#talk-panel").innerText().catch(() => "?")).split("\n")[0]}`);
    else log(`minute ${m}`);
  }
  await browser.close();
  log("browser closed");
}
