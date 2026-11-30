// Shared steps for the real-Chrome end-to-end scripts (idle-chrome.mjs, store-browser.mjs): launch the
// installed Google Chrome with a fake microphone that plays a WAV file, sign in, pass the 2-step setup when
// routed there, and wait until the store is ready. playwright-core 1.65.0 (Apache-2.0), channel "chrome".
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright-core";

// Chrome's throwaway profile and Playwright's temp files go to .spike-out/tmp (gitignored), never to the
// Mac's shared temp folder (user, 2026-11-07). os.tmpdir() reads TMPDIR when Playwright calls it.
const TMP = resolve(".spike-out/tmp");
mkdirSync(TMP, { recursive: true });
process.env.TMPDIR = TMP;

export const BASE = process.env.BASE ?? "https://virtual-mart.phenomleads.com";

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

/** Complete the 2-step microphone recording check when routed to /setup. */
async function completeSetup(page, log) {
  await page.getByRole("button", { name: /Start the microphone check|Check again|Start recording/ }).first().waitFor({ timeout: 15_000 });
  const startCheck = page.getByRole("button", { name: /Start the microphone check|Check again/ });
  if (await startCheck.isVisible()) await startCheck.click();
  await page.getByRole("button", { name: "Start recording" }).click();
  await page.waitForTimeout(3_000);
  await page.getByRole("button", { name: "Stop recording" }).click();
  await page.getByRole("button", { name: "Play my recording" }).click();
  const finish = page.getByRole("button", { name: /^I heard my voice:/ });
  await page.waitForFunction(
    () => [...document.querySelectorAll("button")].some((b) => b.textContent?.startsWith("I heard my voice") && !b.disabled),
    null,
    { timeout: 30_000 },
  );
  await finish.click();
  log("setup passed");
}

/** Sign in; new users complete /setup?next=dashboard first, then land on /dashboard (Option 1B). */
export async function signIn(page, user, password, log) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel(/Your name for the store/).fill(user);
  await page.getByLabel("Site password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/(dashboard|setup)/);
  if (new URL(page.url()).pathname === "/setup") {
    await completeSetup(page, log);
    await page.waitForURL(/\/dashboard/);
  }
  await page.getByRole("heading", { name: "Neighborhood rooms" }).waitFor();
  await page.locator("#delivery-street, .addr-saved-bar").first().waitFor({ timeout: 15_000 });
  log("signed in");
}

/** Ensure a delivery address (and optional hubCode) is saved on /dashboard using the pre-filled sample text. */
export async function ensureAddress(page, log, city = "toronto", hubCode) {
  const cityBtnName = city === "san-francisco" ? "San Francisco (California)" : "Toronto (Ontario)";
  const cityBtn = page.getByRole("button", { name: cityBtnName });
  if ((await cityBtn.getAttribute("aria-pressed")) !== "true") {
    await cityBtn.click();
  }

  const savedBar = page.locator(".addr-saved-bar");
  if (await savedBar.isVisible()) {
    if (!hubCode || (await savedBar.innerText()).includes(`(${hubCode})`)) return;
    await page.getByRole("button", { name: "Edit address" }).click();
  }

  await page.locator("#delivery-street").waitFor({ timeout: 10_000 });
  if (hubCode) {
    await page.locator("#delivery-hub-select").selectOption(hubCode);
  }
  await page.getByRole("button", { name: "Save delivery address" }).click();
  await savedBar.waitFor({ timeout: 15_000 });
  log(`saved ${city} delivery address${hubCode ? ` (${hubCode})` : ""}`);
}

/** On the dashboard: save matching address/hub, switch to Public rooms tab, and enter/start `roomName` on Card #1. */
export async function enterRoom(page, roomName = "Downtown Toronto (M5V)", log) {
  const codeMatch = /\(([A-Z0-9]{3,5})\)/.exec(roomName);
  const areaCode = codeMatch?.[1] ?? "M5V";
  const city = /^\d/.test(areaCode) ? "san-francisco" : "toronto";
  await ensureAddress(page, log, city, areaCode);

  const pubTab = page.getByRole("tab", { name: /^Public rooms/ });
  if ((await pubTab.getAttribute("aria-selected")) !== "true") {
    await pubTab.click();
  }

  const card = page.locator("li.room-card", { hasText: roomName }).first();
  await card.waitFor({ timeout: 10_000 });
  if ((await card.innerText()).includes("Your room")) return log(`already in ${roomName}`);

  await card.getByRole("button", { name: /^(Enter|Move to) / }).click();
  await page.locator("li.room-card.mine").first().waitFor({ timeout: 15_000 });
  log(`entered ${roomName}`);
}

/**
 * Sign in, optionally enter/start `room` on the dashboard, and open the store page until ready.
 */
export async function openStore(page, user, password, log, room) {
  await signIn(page, user, password, log);
  if (room) await enterRoom(page, room, log);
  await goToStore(page, log);
}

/** From the dashboard: ensure address is saved, click New order, run /setup if routed there, and wait until store is ready. */
export async function goToStore(page, log) {
  if (await page.locator("#delivery-street").isVisible()) {
    await ensureAddress(page, log);
  }
  await page.getByRole("button", { name: /New order: go to the store/ }).click();
  // Wait for either Setup's heading or Store's ready/start prompt so async beforeLoad redirects settle cleanly.
  const setupHeading = page.getByRole("heading", { name: "Before you shop: check your microphone" });
  const storePrompt = page.locator("p, button").filter({ hasText: /Ready\. Hold F|Press any key to start shopping|Start shopping/ }).first();
  await Promise.race([
    setupHeading.waitFor({ timeout: 20_000 }),
    storePrompt.waitFor({ timeout: 20_000 }),
  ]);
  if (await setupHeading.isVisible()) {
    await completeSetup(page, log);
    await page.waitForURL((u) => u.pathname === "/");
  }

  await storePrompt.waitFor({ timeout: 30_000 });
  const start = page.getByRole("button", { name: "Start shopping" });
  if (await start.isVisible()) {
    await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.textContent === "Start shopping" && !b.disabled), null, { timeout: 30_000 });
    await start.click();
  }
  await page.locator("p", { hasText: "Ready. Hold F and talk to the store assistant." }).first().waitFor({ timeout: 30_000 });
  log("store ready");
}
