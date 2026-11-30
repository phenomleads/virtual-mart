#!/usr/bin/env node
// Phase 2 Addendum A (neighborhood rooms), online in real Chrome with two shoppers (speech silenced):
// A and B enter the same room on the dashboard. A checks out first ($10.00 share), B second ($5.00 share);
// A's Block party tab shows B's order; A's dashboard shows A's share down to $5.00, waiting for the hour.
// Then the shared room log: A talks at the block party (fake microphone), and B, loading the room, sees
// A's line from the server. Last, the one-tab rule: A opens a second tab and the first one stops.
// Both usernames must not have placed an order in a room this hour (orders are final; the place is held).
// Usage: SITE_PASSWORD=... [ROOM="Downtown Toronto (M5V)"] node scripts/e2e/checkout.mjs <userA> <userB> <voice.wav>
import { goToStore, launchChrome, logger, openStore } from "./chrome-session.mjs";

const [userA, userB, wav] = process.argv.slice(2);
const ROOM = process.env.ROOM ?? "Downtown Toronto (M5V)";
if (!userA || !userB || !wav || !process.env.SITE_PASSWORD) {
  console.error('Usage: SITE_PASSWORD=... [ROOM="Downtown Toronto (M5V)"] node scripts/e2e/checkout.mjs <userA> <userB> <voice.wav>');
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
  await openStore(page, user, process.env.SITE_PASSWORD, log, ROOM);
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

async function checkoutWithRoom(page, who) {
  await page.getByRole("button", { name: "Go to checkout" }).click();
  await page.getByRole("heading", { name: "Checkout" }).waitFor();
  const share = page.getByLabel(new RegExp(`Share the delivery with your ${ROOM.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} neighbors`));
  await share.waitFor({ timeout: 10_000 });
  check(`${who}: the room's shared delivery is offered and chosen first`, await share.isChecked());
  return share;
}

try {
  const a = await shopper(userA);
  const shareA = await checkoutWithRoom(a, "A");
  check("A: focus moves to the Checkout heading", (await a.evaluate(() => document.activeElement?.textContent)) === "Checkout");
  check("A: first order pays the whole fee: ($2.99 + $10.00) + Tax (13%) = $14.68", (await shareA.locator("xpath=..").innerText()).includes("$10.00") && (await a.locator(".checkout-side .totals").innerText()).includes("$14.68"));
  await a.getByRole("button", { name: /^Place my order/ }).click();
  const placedA = a.getByRole("heading", { name: /Order VM-\w+ is placed/ });
  await placedA.waitFor({ timeout: 15_000 });
  const orderA = (await placedA.innerText()).match(/VM-\w+/)?.[0];
  check("A: order placed and cart emptied", Boolean(orderA) && (await a.locator(".cart-line").count()) === 0);
  check("A: confirmation says it waits for the room's hour", (await a.locator(".order").innerText()).includes("Waiting: goes to the store with your neighbors' orders"));

  const b = await shopper(userB);
  const shareB = await checkoutWithRoom(b, "B");
  check("B: second order's share is $5.00", (await shareB.locator("xpath=..").innerText()).includes("$5.00"));
  await b.getByLabel("Demo card ending 4242 (no real payment)").check();
  check("B: total is ($2.99 + $5.00) + Tax (13%) = $9.03", (await b.locator(".checkout-side .totals").innerText()).includes("$9.03"));
  await b.getByRole("button", { name: /^Place my order/ }).click();
  await b.getByRole("heading", { name: /is placed/ }).waitFor({ timeout: 15_000 });

  // A sees B in the room with B's order (Addendum A items 8 and 15).
  await a.getByRole("button", { name: "Back to the store" }).click();
  await a.getByRole("tab", { name: /Block party/ }).click();
  const members = a.locator("ul.members");
  await a.waitForFunction((u) => document.querySelector("ul.members")?.textContent?.includes(`${u}: checked out`), userB, { timeout: 10_000 });
  check("A: Block party tab lists B's order with its items", (await members.innerText()).includes(`${userB}: checked out: 1 × Roma Tomatoes`));
  check("A: Block party tab shows the room clock", /.+: \d+ minutes? left, ends at/.test(await a.locator(".room-head").innerText()));

  // Shared room log: A talks at the block party (the fake microphone plays the WAV); B loads it from the server.
  const blue = a.getByRole("button", { name: "Talk at the block party" });
  await blue.click();
  await a.locator("p", { hasText: /You are talking and listening/ }).waitFor({ timeout: 30_000 });
  await a.waitForTimeout(6_000);
  await blue.click();
  const said = await a
    .waitForFunction((u) => [...document.querySelectorAll(".talk-list .who")].some((w) => w.textContent === u), userA, { timeout: 30_000 })
    .then(() => true)
    .catch(() => false);
  check("A: own words appear in the block party log (live transcription)", said);
  await b.getByRole("button", { name: "Back to the store" }).click();
  await b.getByRole("tab", { name: /Block party/ }).click();
  const fromServer = await b
    .waitForFunction((u) => [...document.querySelectorAll(".talk-list .who")].some((w) => w.textContent === u), userA, { timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  check("B: sees A's line from the shared room log without being in the voice chat", fromServer);

  // A's dashboard: the share dropped to $5.00 and waits for the room's hour.
  await a.getByRole("link", { name: "Dashboard", exact: true }).click();
  await a.getByRole("heading", { name: "Your orders", exact: true }).waitFor();
  const aOrder = a.locator("li", { hasText: orderA ?? "none" }).filter({ has: a.locator(".order") });
  await aOrder.first().waitFor({ timeout: 10_000 });
  const aText = await aOrder.first().innerText();
  check("A: dashboard shows 2 orders sharing and a $5.00 share now", aText.includes("2 orders share the $10.00 delivery") && aText.includes("$5.00 now"));
  check("A: dashboard status is waiting for the hour", aText.includes("Waiting:"));
  check("A: room picker shows the room with 2 people", (await a.locator("li.room-card.mine", { hasText: ROOM }).innerText()).includes("2 of 5 people"));
  check("A: a checked-out shopper cannot leave the room", (await a.getByRole("button", { name: `Leave ${ROOM}` }).count()) === 0);

  // One store tab per username (Addendum A item 16): B's first tab stops when B opens a second one.
  const b2 = await b.context().newPage();
  await b2.addInitScript(() => {
    speechSynthesis.speak = () => {};
  });
  await b2.goto(new URL("/dashboard", b.url()).toString());
  await b2.getByRole("heading", { name: "Neighborhood rooms" }).waitFor();
  await goToStore(b2, log);
  const stopped = await b
    .locator(".problem-box", { hasText: "opened in another tab" })
    .waitFor({ timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  check("B: the first tab stops when a second tab opens", stopped);
  await b.waitForTimeout(5_000);
  check("B: the second tab stays connected (no ping-pong)", await b2.locator("p", { hasText: "Ready. Hold F and talk to the store assistant." }).first().isVisible());
  check("no page errors", errors.length === 0);
  for (const e of errors) log(e.slice(0, 200));
} finally {
  await browser.close();
}
const failed = checks.filter((ok) => !ok).length;
log(failed ? `${failed} FAILED` : `all ${checks.length} passed`);
process.exit(failed ? 1 : 0);
