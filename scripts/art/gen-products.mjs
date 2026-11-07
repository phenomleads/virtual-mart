#!/usr/bin/env node
// Product pictures (phase 2 task 4.1, PRD01 D71): one FLUX.1 schnell image per product on Workers AI
// (model licence Apache-2.0, huggingface.co/black-forest-labs/FLUX.1-schnell). No text, logos or real brands
// in any picture; names and brands are drawn by the page. 1024 px output is shrunk to 512 px with macOS sips.
// Every picture is recorded in public/products/manifest.json (model, prompt, date, licence).
// Usage: set -a; . ./.env.local; set +a; node scripts/art/gen-products.mjs [id ...]   (no ids = all)
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
const MODEL = "@cf/black-forest-labs/flux-1-schnell";
const OUT = "public/products";
const STYLE = "studio product photo for a grocery store, single item centered, soft warm light, plain dark slate gray background, photorealistic, no text, no letters, no numbers, no logo, blank label";
const PRODUCTS = {
  "tomato-roma": "three ripe red Roma tomatoes, elongated plum-shaped tomatoes",
  "tomato-cherry": "a small open cardboard punnet heaped with shiny red cherry tomatoes",
  "milk-2": "a plain white plastic 4 liter milk jug with a blue cap and a blank label",
  "cheddar-old": "a large wedge of orange aged cheddar cheese filling the frame, on a wooden board",
  "eggs-large": "an open gray cardboard carton of twelve large brown eggs",
  "bread-whole-wheat": "three slices of whole wheat toast bread stacked, seen from the side, brown crust, speckled brown crumb",
  "peanut-butter": "a large open clear glass jar full of smooth creamy peanut butter, plain glass with nothing printed, a few shelled peanuts in front",
  "granola-honey-almond": "a small bowl of honey almond granola clusters with whole almonds, a blank kraft paper pouch behind it",
  "tofu-firm": "a white block of firm tofu with a few cubes cut, on a plain round white plate, clean surface",
  "rice-beverage": "a plain white 1.89 liter carton of rice drink with a blank label, a glass of white drink beside it",
};
if (!account || !token) {
  console.error("Load .env.local first: set -a; . ./.env.local; set +a");
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });
const manifestPath = `${OUT}/manifest.json`;
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : {};
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(PRODUCTS);
for (const id of wanted) {
  const prompt = `${PRODUCTS[id]}, ${STYLE}`;
  // oxlint-disable-next-line no-await-in-loop -- one image at a time keeps the cost and rate predictable
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ prompt, steps: 8 }),
  });
  // oxlint-disable-next-line no-await-in-loop
  const json = await res.json();
  if (!json.success) {
    console.error(id, res.status, JSON.stringify(json.errors).slice(0, 300));
    process.exit(1);
  }
  const file = `${OUT}/${id}.jpg`;
  writeFileSync(file, Buffer.from(json.result.image, "base64"));
  execFileSync("sips", ["-Z", "512", file], { stdio: "ignore" });
  manifest[`${id}.jpg`] = { model: MODEL, licence: "Apache-2.0 (model); output owned by Virtual Mart", steps: 8, prompt, generated: new Date().toISOString() };
  console.info(`${id}.jpg`);
}
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
