#!/usr/bin/env node
// Phase 2 & Phase 3 store screen, online smoke test in real Chrome (keyboard and mouse, fake microphone):
// ThemeToggle ("Light mode" in dark, "Dark mode" in light, aria-pressed true in light), 30 products (5 pages),
// 12 coupons, typed search, Add to cart, + and -, the gold mic button (press, talk, press again), tab switch,
// Block party "Go to dashboard to select or create a room" link, and J outside a room.
// Usage: SITE_PASSWORD=... node scripts/e2e/store-ui.mjs <username> <request.wav>
import { goToStore, launchChrome, logger, signIn } from "./chrome-session.mjs";

const [user, wav] = process.argv.slice(2);
if (!user || !wav || !process.env.SITE_PASSWORD) {
  console.error("Usage: SITE_PASSWORD=... node scripts/e2e/store-ui.mjs <username> <request.wav>");
  process.exit(2);
}
const log = logger();
const errors = [];
const checks = [];
const check = (name, ok) => {
  checks.push([name, ok]);
  log(`${ok ? "PASS" : "FAIL"} ${name}`);
};
const browser = await launchChrome(wav);
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript(() => {
    // Silent test run; what would have been spoken is kept for the checks.
    window.vmSaid = [];
    speechSynthesis.speak = (u) => {
      window.vmSaid.push(u.text);
      setTimeout(() => u.onend?.(new Event("end")), 50);
    };
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await signIn(page, user, process.env.SITE_PASSWORD, log);
  const leave = page.getByRole("button", { name: /^Leave / });
  if (await leave.count()) {
    await leave.first().click();
    await page.getByText(/You left /).first().waitFor();
    log("left the room first");
  }
  await goToStore(page, log);

  // ThemeToggle check (Phase 3 F2, Requirement 10.1, 10.2)
  const themeBtn = page.locator(".theme-toggle-btn");
  const initialLabel = await themeBtn.innerText();
  const initialPressed = await themeBtn.getAttribute("aria-pressed");
  check("ThemeToggle starts in dark mode ('Light mode', aria-pressed=false)", initialLabel === "Light mode" && initialPressed === "false");
  await themeBtn.click();
  check(
    "ThemeToggle switches to light mode ('Dark mode', aria-pressed=true, data-theme=light)",
    (await themeBtn.innerText()) === "Dark mode" &&
      (await themeBtn.getAttribute("aria-pressed")) === "true" &&
      (await page.locator("html").getAttribute("data-theme")) === "light",
  );
  await themeBtn.click();
  check("ThemeToggle switches back to dark mode", (await page.locator("html").getAttribute("data-theme")) === "dark");

  const cartLines = page.locator(".cart-line");
  // Start from an empty cart.
  while ((await cartLines.count()) > 0) {
    // oxlint-disable-next-line no-await-in-loop
    await cartLines.first().locator(".remove-btn").click();
    // oxlint-disable-next-line no-await-in-loop
    await page.waitForTimeout(700);
  }
  const box = await page.locator(".stage").boundingBox();
  check("stage keeps 16:9 when scaled", Math.abs(box.width / box.height - 16 / 9) < 0.01);
  check("shows first 6 of 30 products", (await page.locator(".card").count()) === 6 && (await page.getByRole("heading", { name: /All products: 1 to 6 of 30/ }).count()) === 1);

  await page.getByLabel("Search products").fill("tomatoes");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("heading", { name: /Results for "tomatoes"/ }).waitFor();
  check("typed search finds 2 tomatoes", (await page.locator(".card").count()) === 2);
  check("Roma card shows its coupon and end date", (await page.locator(".card", { hasText: "Roma Tomatoes" }).innerText()).includes("ends January 31, 2027"));

  await page.getByRole("button", { name: /^Add (to cart|1 more).*: Roma Tomatoes$/ }).click();
  await cartLines.filter({ hasText: "Roma Tomatoes" }).waitFor({ timeout: 10_000 });
  await page.getByRole("button", { name: "Add one Roma Tomatoes" }).click();
  await page.waitForFunction(() => document.querySelector(".cart-line .n")?.textContent?.includes("2"), null, { timeout: 10_000 });
  const totals = await page.locator(".totals").innerText();
  check("cart shows 2 Roma with coupon savings and HST ($6.98 - $1.00 = $5.98, + $0.78 = $6.76)", totals.includes("$6.98") && totals.includes("$1.00") && totals.includes("$0.78") && totals.includes("$6.76"));
  const status = await page.locator('[role="status"]').innerText();
  check("one status line for the screen reader", /Roma Tomatoes: 2\. Your cart has 2 items/.test(status));
  await page.getByRole("button", { name: "Remove one Roma Tomatoes" }).click();
  await page.waitForFunction(() => document.querySelector(".cart-line .n")?.textContent?.includes("1"), null, { timeout: 10_000 });
  check("minus button lowers the quantity", true);

  // Numbered pages: 30 products, 6 per page (5 pages).
  await page.getByLabel("Search products").fill("");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("button", { name: "Page 5" }).click();
  check("page 5 shows the last 6 of 30 products and is marked current", (await page.locator(".card").count()) === 6 && (await page.getByRole("button", { name: "Page 5" }).getAttribute("aria-current")) === "page");
  const lastAdd = page.locator(".card").last().locator(".add-btn");
  check("long cards are not cut off: the last card's Add button can be scrolled into view", await lastAdd.scrollIntoViewIfNeeded().then(() => lastAdd.isVisible()));

  await page.getByRole("button", { name: /Coupons \(12\)/ }).click();
  await page.getByRole("heading", { name: /Coupons today: 1 to 6 of 12/ }).waitFor();
  check("Coupons button lists 12 products across 2 pages", (await page.locator(".card").count()) === 6);

  // Gold mic button: press, the fake microphone says the request, press again to send.
  const gold = page.getByRole("button", { name: "Talk to the store assistant" });
  await gold.click();
  await page.waitForFunction(() => document.querySelector('[aria-label="Talk to the store assistant"]')?.getAttribute("aria-pressed") === "true", null, { timeout: 10_000 });
  await page.waitForTimeout(4_000);
  await gold.click();
  check("gold mic turns off after the second press", (await gold.getAttribute("aria-pressed")) === "false");
  const said = await page.evaluate(() => window.vmSaid.join(" | "));
  check("spoken cues: 'store assistant enabled' on, 'store assistant disabled' off", /store assistant enabled/.test(said) && /store assistant disabled/.test(said));
  await page.locator(".talk-list li").nth(1).waitFor({ timeout: 45_000 });
  check("store assistant answered the spoken request", (await page.locator(".talk-list").innerText()).includes("Store assistant"));

  await page.getByRole("tab", { name: /Block party/ }).click();
  check("Block party tab selected", (await page.getByRole("tab", { name: /Block party/ }).getAttribute("aria-selected")) === "true");
  const goDashLink = page.locator("a.go-dash-btn");
  check(
    "Block party tab shows 'Go to dashboard to select or create a room' link when in no room",
    (await goDashLink.count()) === 1 && (await goDashLink.getAttribute("href")) === "/dashboard?focus=rooms",
  );
  await page.keyboard.press("ArrowLeft");
  check("arrow key returns to the store assistant tab", (await page.getByRole("tab", { name: /Store assistant/ }).getAttribute("aria-selected")) === "true");

  // This shopper is in no room (Addendum A item 14): J says to choose a room first.
  await page.locator("h1").focus();
  await page.keyboard.down("j");
  await page.waitForTimeout(700);
  await page.keyboard.up("j");
  await page.locator(".problem-box", { hasText: "Choose a room first to talk with your neighbors" }).waitFor({ timeout: 10_000 }).catch(() => {});
  check("J outside a room says: Choose a room first", (await page.locator(".problem-box").innerText().catch(() => "")).includes("Choose a room first"));
  // The back button to the dashboard is the first control, top left of the store (user, 2026-11-09).
  const back = page.getByRole("link", { name: "Dashboard", exact: true });
  const backBox = await back.boundingBox();
  const stageBox = await page.locator(".stage").boundingBox();
  check("Dashboard back button is top left and large", (await back.count()) === 1 && backBox.x - stageBox.x < stageBox.width * 0.1 && backBox.y - stageBox.y < stageBox.height * 0.1 && backBox.height >= 0.05 * stageBox.height);

  check("no page errors", errors.length === 0);
  for (const e of errors) log(`error: ${e.slice(0, 200)}`);
} finally {
  await browser.close();
}
const failed = checks.filter(([, ok]) => !ok).length;
log(failed ? `${failed} FAILED` : `all ${checks.length} passed`);
process.exit(failed ? 1 : 0);
