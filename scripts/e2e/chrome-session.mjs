// Shared steps for the real-Chrome end-to-end scripts (idle-chrome.mjs, store-browser.mjs): launch the
// installed Google Chrome with a fake microphone that plays a WAV file, sign in, pass the 2-step setup and
// wait until the store is ready. playwright-core 1.65.0 (Apache-2.0), channel "chrome": no browser download.
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright-core";

// Chrome's throwaway profile and Playwright's temp files go to .spike-out/tmp (gitignored), never to the
// Mac's shared temp folder (user, 2026-11-07). os.tmpdir() reads TMPDIR when Playwright calls it.
const TMP = resolve(".spike-out/tmp");
mkdirSync(TMP, { recursive: true });
process.env.TMPDIR = TMP;

export const BASE = process.env.BASE ?? "https://virtual-mart.phenomleads.workers.dev";

/** Times are printed in Toronto time (user, 2026-11-07), for example "2026-11-06 21:04:03 EST". */
export const torontoTime = (d = new Date()) => `${d.toLocaleString("sv-SE", { timeZone: "America/Toronto" })} ${d.toLocaleTimeString("en-US", { timeZone: "America/Toronto", timeZoneName: "short" }).split(" ").pop()}`;

export function logger() {
  const t0 = Date.now();
  return (msg) => console.info(`${torontoTime()} +${Math.round((Date.now() - t0) / 1000)}s ${msg}`);
}

/** Chrome with a fake microphone. `wav` (absolute path) is what the microphone "hears", on a loop. */
export async function launchChrome(wav) {
  const args = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"];
  if (wav) args.push(`--use-file-for-fake-audio-capture=${wav}`);
  return chromium.launch({ channel: "chrome", headless: process.env.HEADED !== "1", args });
}

/** Sign in; the dashboard opens (D92). */
export async function signIn(page, user, password, log) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel(/Your name for the store/).fill(user);
  await page.getByLabel("Site password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/dashboard/);
  await page.getByRole("heading", { name: "Neighborhood rooms" }).waitFor();
  log("signed in");
}

/** On the dashboard: take a place in a room (for example "Toronto West") unless already in it. */
export async function enterRoom(page, roomName, log) {
  const card = page.locator("li.room-card", { hasText: roomName }).first();
  await card.waitFor();
  if ((await card.innerText()).includes("Your room")) return log(`already in ${roomName}`);
  await card.getByRole("button", { name: new RegExp(`^(Enter|Move to) ${roomName}$`) }).click();
  await page.locator("li.room-card.mine", { hasText: roomName }).waitFor({ timeout: 10_000 });
  log(`entered ${roomName}`);
}

/**
 * Sign in, pass setup (record, play back, confirm) and wait until the store page says it is ready.
 * `room`: a room to enter on the dashboard first (shared delivery and block party).
 */
export async function openStore(page, user, password, log, room) {
  await signIn(page, user, password, log);
  if (room) await enterRoom(page, room, log);
  await goToStore(page, log);
}

/** From the dashboard: New order, the 2-step setup, and wait until the store is ready. */
export async function goToStore(page, log) {
  await page.getByRole("button", { name: "New order: go to the store" }).click();
  await page.waitForURL(/\/setup/);

  await page.getByRole("button", { name: /Start the microphone check|Check again/ }).click();
  await page.getByRole("button", { name: "Start recording" }).click();
  await page.waitForTimeout(3_000);
  await page.getByRole("button", { name: "Stop recording" }).click();
  await page.getByRole("button", { name: "Play my recording" }).click();
  const enter = page.getByRole("button", { name: "I heard my voice: enter the store" });
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.textContent?.startsWith("I heard my voice") && !b.disabled), null, { timeout: 30_000 });
  await enter.click();
  await page.waitForURL((u) => u.pathname === "/");
  log("setup passed");

  // Coming from setup, the click there counts as a user action, so the store usually starts by itself;
  // Start shopping only shows when Chrome blocked the opening message.
  // p and button only: the hidden screen-reader line (role="status") says the same words and is never visible.
  await page.locator("p, button").filter({ hasText: /Ready\. Hold F|Press any key to start shopping|Start shopping/ }).first().waitFor({ timeout: 30_000 });
  const start = page.getByRole("button", { name: "Start shopping" });
  if (await start.isVisible()) {
    await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.textContent === "Start shopping" && !b.disabled), null, { timeout: 30_000 });
    await start.click();
  }
  await page.locator("p", { hasText: "Ready. Hold F and talk to the store assistant." }).first().waitFor({ timeout: 30_000 });
  log("store ready");
}
