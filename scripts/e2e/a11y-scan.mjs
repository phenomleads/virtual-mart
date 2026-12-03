#!/usr/bin/env node
// Phase 3 task 10.1: WCAG 2.2 AA scan of every screen (Login, Setup, Dashboard without and with a private room,
// Store, Checkout) in BOTH Dark_Theme and Light_Theme with axe-core in real Chrome.
// Also verifies: zero console errors on the Login_Page before sign-in, remembered theme carries across pages,
// and Setup h1 focus on first mount.
// Usage: SITE_PASSWORD=... [ROOM="Downtown Toronto (M5V)"] node scripts/e2e/a11y-scan.mjs <username> <voice.wav>
import { AxeBuilder } from "@axe-core/playwright";
import { BASE, ensureAddress, enterRoom, goToStore, launchChrome, logger, signIn } from "./chrome-session.mjs";

const [user, wav] = process.argv.slice(2);
const log = logger();
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
let total = 0;
let checkFailures = 0;

function verify(name, ok) {
  if (!ok) checkFailures += 1;
  log(`${ok ? "PASS" : "FAIL"} ${name}`);
}

const browser = await launchChrome(wav);
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const loginConsoleErrors = [];
let onLogin = true;
page.on("console", (m) => {
  if (onLogin && m.type() === "error") loginConsoleErrors.push(m.text());
});
page.on("pageerror", (e) => {
  if (onLogin) loginConsoleErrors.push(e.message);
});

await page.addInitScript(() => {
  speechSynthesis.speak = () => {};
});

async function scan(name) {
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  total += r.violations.length;
  log(`${r.violations.length ? "FAIL" : "PASS"} ${name}: ${r.violations.length} violations, ${r.passes.length} rules passed`);
  for (const v of r.violations) log(`   ${v.id} (${v.impact}): ${v.help} -> ${v.nodes.map((n) => n.target.join(" ")).slice(0, 4).join(" | ")}`);
}

async function scanBothThemes(name) {
  const toggle = page.locator(".theme-toggle-btn");
  verify(`${name}: ThemeToggle present`, (await toggle.count()) === 1);
  const current = await page.locator("html").getAttribute("data-theme");
  const other = current === "light" ? "dark" : "light";
  await scan(`${name} (${current})`);
  await toggle.click();
  await scan(`${name} (${other})`);
  await toggle.click();
}

try {
  // 1. Open "/" signed out -> redirects to /login with 0 console errors (vm_signed_in check, Requirement 20.3).
  await page.goto(`${BASE}/`);
  await page.getByLabel(/Your name for the store/).waitFor();
  verify("login page: zero console errors before sign-in", loginConsoleErrors.length === 0);
  await scanBothThemes("login");

  // Switch to light mode on Login and verify the remembered choice carries across pages (Requirement 10.6).
  await page.locator(".theme-toggle-btn").click();
  verify("login page: switched to light mode", (await page.locator("html").getAttribute("data-theme")) === "light");

  onLogin = false;
  await signIn(page, user, process.env.SITE_PASSWORD, log);
  await page.waitForTimeout(1500);
  verify("dashboard: remembered light mode from login", (await page.locator("html").getAttribute("data-theme")) === "light");
  // Return to dark mode as baseline, scan the Step 2/Step 3 pre-filled address editor + disabled tabs + preview cards.
  await page.locator(".theme-toggle-btn").click();
  await scanBothThemes("dashboard: address editor open and disabled tabs");

  await ensureAddress(page, log, "toronto", "M5V");
  await scanBothThemes("dashboard: Public rooms tab (sorted hub cards)");

  // 2. Switch to Private rooms tab, scan the + Create private room card (collapsed and expanded), create a private room, and scan again.
  await page.getByRole("tab", { name: /^Private rooms/ }).click();
  await scanBothThemes("dashboard: Private rooms tab (+ Create card collapsed)");

  const createPrivBtn = page.getByRole("button", { name: "+ Create private room" });
  if (await createPrivBtn.count()) {
    await createPrivBtn.click();
    await scanBothThemes("dashboard: Private rooms tab (+ Create form expanded)");
    await page.getByLabel(/Room name/).fill("A11y Scan Room");
    await page.getByRole("button", { name: "Start private room", exact: true }).click();
    await page.locator("li.room-card.mine", { hasText: "A11y Scan Room" }).waitFor({ timeout: 15_000 });
    await scanBothThemes("dashboard: Private rooms tab with owned room");
  }

  await enterRoom(page, process.env.ROOM ?? "Downtown Toronto (M5V)", log);
  await scanBothThemes("dashboard: Public rooms tab with entered room");

  // 3. Setup page: verify h1 focus on initial open and scan both themes (Requirement 20.1).
  await page.goto(`${BASE}/setup`);
  await page.getByRole("heading", { name: "Before you shop: check your microphone" }).waitFor();
  const focusedTag = await page.evaluate(() => document.activeElement?.tagName);
  verify("setup page: h1 receives focus on open", focusedTag === "H1");
  await scanBothThemes("setup");

  // 4. Store and Checkout in both themes.
  await page.goto(`${BASE}/dashboard`);
  await page.getByRole("button", { name: /New order: go to the store/ }).waitFor();
  await goToStore(page, log);
  await scanBothThemes("store: all products");

  await page.getByLabel("Search products").fill("milk");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("button", { name: /^Add (to cart|1 more).*: 2% Milk$/ }).click();
  await page.locator(".cart-line").first().waitFor();
  await scanBothThemes("store: search results and cart");

  await page.getByRole("button", { name: /Coupons \(/ }).click();
  await scanBothThemes("store: coupons");

  await page.getByRole("tab", { name: /Block party/ }).click();
  await scanBothThemes("store: Block party tab");
  await page.getByRole("tab", { name: /Store assistant/ }).click();

  await page.getByRole("button", { name: "Go to checkout" }).click();
  await page.getByRole("heading", { name: "Checkout" }).waitFor();
  await scanBothThemes("checkout");

  await page.getByRole("button", { name: "Back to the store" }).click();
  await page.locator(".cart-line").first().locator(".remove-btn").click();
  await page.waitForTimeout(800);
} finally {
  await browser.close();
}
log(total || checkFailures ? `${total} axe violations, ${checkFailures} check failures` : "no violations, all checks passed");
process.exit(total || checkFailures ? 1 : 0);
