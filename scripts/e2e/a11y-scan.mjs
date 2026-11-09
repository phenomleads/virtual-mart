#!/usr/bin/env node
// Phase 2 task 8.2: WCAG 2.2 AA scan of every screen on the live site with axe-core (the engine behind
// Lighthouse's accessibility audit), in real Chrome. Speech is silenced. Prints each violation with its nodes.
// The shopper enters a room (ROOM, default Toronto West) so the Block party tab and checkout show it.
// Usage: SITE_PASSWORD=... [ROOM="Toronto West"] node scripts/e2e/a11y-scan.mjs <username> <voice.wav>
import { AxeBuilder } from "@axe-core/playwright";
import { BASE, enterRoom, goToStore, launchChrome, logger, signIn } from "./chrome-session.mjs";

const [user, wav] = process.argv.slice(2);
const log = logger();
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
let total = 0;
const browser = await launchChrome(wav);
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
await page.addInitScript(() => {
  speechSynthesis.speak = () => {};
});
async function scan(name) {
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  total += r.violations.length;
  log(`${r.violations.length ? "FAIL" : "PASS"} ${name}: ${r.violations.length} violations, ${r.passes.length} rules passed`);
  for (const v of r.violations) log(`   ${v.id} (${v.impact}): ${v.help} -> ${v.nodes.map((n) => n.target.join(" ")).slice(0, 4).join(" | ")}`);
}
try {
  await page.goto(`${BASE}/login`);
  await page.getByLabel(/Your name for the store/).waitFor();
  await scan("login");
  await signIn(page, user, process.env.SITE_PASSWORD, log);
  await page.waitForTimeout(1500); // orders and allergies loaded
  await scan("dashboard");
  await enterRoom(page, process.env.ROOM ?? "Toronto West", log);
  await scan("dashboard: in a room");
  await goToStore(page, log);
  await scan("store: all products");
  await page.getByLabel("Search products").fill("milk");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("button", { name: /^Add (to cart|1 more).*: 2% Milk$/ }).click();
  await page.locator(".cart-line").first().waitFor();
  await scan("store: search results and cart");
  await page.getByRole("button", { name: /Coupons \(/ }).click();
  await scan("store: coupons");
  await page.getByRole("tab", { name: /Block party/ }).click();
  await scan("store: Block party tab");
  await page.getByRole("tab", { name: /Store assistant/ }).click();
  await page.getByRole("button", { name: "Go to checkout →" }).click();
  await page.getByRole("heading", { name: "Checkout" }).waitFor();
  await scan("checkout");
  await page.getByRole("button", { name: "← Back to the store" }).click();
  await page.locator(".cart-line").first().locator(".remove-btn").click();
  await page.waitForTimeout(800);
} finally {
  await browser.close();
}
log(total ? `${total} violations in total` : "no violations");
process.exit(total ? 1 : 0);
