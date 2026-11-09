#!/usr/bin/env node
// Phase 2 task 7, online in real Chrome with two shoppers (speech silenced): A starts a group delivery,
// B joins it and pays a $5.00 share, A's "Your orders" then shows $5.00, B leaves and A is back to $10.00.
// Usage: SITE_PASSWORD=... node scripts/e2e/checkout.mjs <userA> <userB> <voice.wav>
import { launchChrome, logger, openStore } from "./chrome-session.mjs";

const [userA, userB, wav] = process.argv.slice(2);
if (!userA || !userB || !wav || !process.env.SITE_PASSWORD) {
  console.error("Usage: SITE_PASSWORD=... node scripts/e2e/checkout.mjs <userA> <userB> <voice.wav>");
  process.exit(2);
}
const log = logger();
const checks = [];
const check = (name, ok) => {
  checks.push(ok);
  log(`${ok ? "PASS" : "FAIL"} ${name}`);
};
const errors = [];
const browser = await launchChrome(wav);

async function shopper(user) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    speechSynthesis.speak = () => {};
  });
  page.on("pageerror", (e) => errors.push(`${user}: ${e.message}`));
  await openStore(page, user, process.env.SITE_PASSWORD, log);
  const lines = page.locator(".cart-line");
  while ((await lines.count()) > 0) {
    await lines.first().locator(".remove-btn").click();
    await page.waitForTimeout(600);
  }
  await page.getByLabel("Search products").fill("roma");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("button", { name: /^Add (to cart|1 more).*: Roma Tomatoes$/ }).click();
  await lines.first().waitFor({ timeout: 10_000 });
  return page;
}

try {
  const a = await shopper(userA);
  await a.getByRole("button", { name: "Go to checkout →" }).click();
  await a.getByRole("heading", { name: "Checkout" }).waitFor();
  check("A: focus moves to the Checkout heading", (await a.evaluate(() => document.activeElement?.textContent)) === "Checkout");
  check("A: alone costs ($2.99 + $10.00) + 13% HST = $14.68", (await a.locator(".checkout-side .totals").innerText()).includes("$14.68"));
  await a.getByLabel(/Start a group delivery/).check();
  await a.getByRole("button", { name: /^Place my order/ }).click();
  const placedA = a.getByRole("heading", { name: /Order VM-\w+ is placed/ });
  await placedA.waitFor({ timeout: 15_000 });
  const orderA = (await placedA.innerText()).match(/VM-\w+/)?.[0];
  check("A: order placed and cart emptied", Boolean(orderA) && (await a.locator(".cart-line").count()) === 0);

  const b = await shopper(userB);
  await b.getByRole("button", { name: "Go to checkout →" }).click();
  const join = b.getByLabel(new RegExp(`Join ${userA}'s group`)).first(); // newest first; older test groups may still be open
  await join.waitFor({ timeout: 10_000 });
  check("B: sees A's group with a $5.00 share", (await join.locator("xpath=..").innerText()).includes("$5.00"));
  await join.check();
  await b.getByLabel("Demo card ending 4242 (no real payment)").check();
  check("B: total is ($2.99 + $5.00) + 13% HST = $9.03", (await b.locator(".checkout-side .totals").innerText()).includes("$9.03"));
  await b.getByRole("button", { name: /^Place my order/ }).click();
  await b.getByRole("heading", { name: /is placed/ }).waitFor({ timeout: 15_000 });

  await a.getByRole("button", { name: /Your orders/ }).click();
  await a.getByRole("heading", { name: /Your orders/ }).waitFor();
  await a.waitForFunction((id) => [...document.querySelectorAll(".orders-list > li")].some((li) => li.textContent?.includes(id) && li.textContent.includes("2 of 10")), orderA, { timeout: 10_000 });
  const aOrder = a.locator(".orders-list > li", { hasText: orderA });
  check("A: share drops to $5.00 with 2 neighbors", (await aOrder.innerText()).includes("2 of 10 neighbors") && (await aOrder.innerText()).includes("$5.00"));

  await b.getByRole("button", { name: "📦 Your orders" }).click();
  await b.getByRole("button", { name: /^Leave the group delivery/ }).first().click();
  await b.waitForFunction(() => document.querySelector(".orders-list > li")?.textContent?.includes("To you alone"), null, { timeout: 10_000 });
  check("B: leaving gives B its own $10.00 delivery", (await b.locator(".orders-list > li").first().innerText()).includes("$10.00"));

  await a.getByRole("button", { name: "← Back to the store" }).click();
  await a.getByRole("button", { name: /Your orders/ }).click();
  await a.waitForFunction((id) => [...document.querySelectorAll(".orders-list > li")].some((li) => li.textContent?.includes(id) && li.textContent.includes("1 of 10")), orderA, { timeout: 10_000 });
  check("A: back to $10.00 after B left", (await a.locator(".orders-list > li", { hasText: orderA }).innerText()).includes("$10.00"));
  check("no page errors", errors.length === 0);
  for (const e of errors) log(e.slice(0, 200));
} finally {
  await browser.close();
}
const failed = checks.filter((ok) => !ok).length;
log(failed ? `${failed} FAILED` : `all ${checks.length} passed`);
process.exit(failed ? 1 : 0);
