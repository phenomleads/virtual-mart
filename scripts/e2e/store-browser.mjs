#!/usr/bin/env node
// Task 8.7: drive the live store in real Chrome with the keyboard only. A fake microphone plays a WAV
// request; the script holds F while it plays, then reads the accessibility tree and the console.
// PASS when the store assistant answered the spoken request, the cart and products are in the
// accessibility tree with names, and there were no console errors.
// Usage: SITE_PASSWORD=... node scripts/e2e/store-browser.mjs <username> <request.wav> [holdMs]
import { writeFileSync } from "node:fs";
import { launchChrome, logger, openStore } from "./chrome-session.mjs";

const [user, wav, holdArg] = process.argv.slice(2);
if (!user || !wav || !process.env.SITE_PASSWORD) {
  console.error("Usage: SITE_PASSWORD=... node scripts/e2e/store-browser.mjs <username> <request.wav> [holdMs]");
  process.exit(2);
}
const holdMs = Number(holdArg ?? 4_000);
const log = logger();
const errors = [];
const browser = await launchChrome(wav);
let pass = false;
try {
  const page = await browser.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 300));
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 300)}`));
  await openStore(page, user, process.env.SITE_PASSWORD, log);

  const talk = page.locator("ol.conversation, [aria-labelledby='talk-title']").first();
  const before = await page.locator("[data-role='assistant']").count();
  await page.keyboard.down("f");
  log(`holding F for ${holdMs} ms`);
  await page.waitForTimeout(holdMs);
  await page.keyboard.up("f");
  log("released F");
  await page.waitForFunction((n) => document.querySelectorAll("[data-role='assistant']").length > n, before, { timeout: 45_000 });
  const lines = (await talk.innerText()).split("\n").filter(Boolean).slice(-2);
  log(`conversation: ${lines.join(" | ")}`);

  const tree = await page.locator("body").ariaSnapshot();
  writeFileSync(".spike-out/store-browser-aria.yml", tree);
  const checks = {
    "h1 Virtual Mart": /heading "Virtual Mart" \[level=1\]/.test(tree),
    "cart heading": /heading "Your cart"/.test(tree),
    // The Products section only appears after a search; the first reply to a new shopper is the allergy question.
    "products heading (if shown)": !(await page.locator("#products-title").count()) || /heading "Products"/.test(tree),
    "conversation heading": /heading "Conversation"/.test(tree),
    "assistant replied": lines.length > 0,
    "no console errors": errors.length === 0,
  };
  for (const [name, ok] of Object.entries(checks)) log(`${ok ? "PASS" : "FAIL"} ${name}`);
  for (const e of errors) log(`console error: ${e}`);
  pass = Object.values(checks).every(Boolean);
  log(`${pass ? "PASS" : "FAIL"} (accessibility tree saved to .spike-out/store-browser-aria.yml)`);
} finally {
  await browser.close();
}
process.exit(pass ? 0 : 1);
