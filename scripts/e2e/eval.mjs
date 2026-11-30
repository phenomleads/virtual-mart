#!/usr/bin/env node
// Task 6.10: store assistant eval against the DEPLOYED store, over the real WebSocket (typed turns, no audio).
// 10 cases x REPEATS; target 30/30 (D12, D16). Each case checks behaviour, not wording.
// Usage: SITE_PASSWORD=... node scripts/e2e/eval.mjs [username] [repeats]
// Uses real models (costs about a cent per run). Leaves the eval shopper's cart empty at the end.
const BASE = process.env.BASE ?? "https://virtual-mart.phenomleads.com";
const user = process.argv[2] ?? "evaluser1";
const REPEATS = Number(process.argv[3] ?? 3);
const TURN_TIMEOUT_MS = 30_000;

const login = await fetch(`${BASE}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: user, password: process.env.SITE_PASSWORD }) });
const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
if (!login.ok || !cookie) throw new Error(`login failed: ${login.status} ${await login.text()}`);

const addrInit = await fetch(`${BASE}/api/profile/address`, {
  method: "POST",
  headers: { cookie, "content-type": "application/json" },
  body: JSON.stringify({ city: "toronto", street: "123 Queen St W, Apt 4B", postalCode: "M5H 2M9", hubCode: "M5V" }),
});
if (!addrInit.ok) throw new Error(`address save failed: ${addrInit.status} ${await addrInit.text()}`);

const ws = new WebSocket(`${BASE.replace(/^http/, "ws")}/agents/shopper-agent/${user}`, { headers: { cookie } });
let state = null; // last vm_state
let waiter = null;
ws.addEventListener("message", (e) => {
  if (typeof e.data !== "string") return;
  const m = JSON.parse(e.data);
  if (m.type === "vm_state") state = m;
  if (m.type === "vm_refused") {
    // For example the 300 turns an hour limit (Requirement 1.6): the run cannot be scored.
    process.stderr.write(`Server refused the turn (${m.reason}): ${m.message}\nUse another username or wait an hour.\n`);
    process.exit(2);
  }
  if (m.type === "vm_turn" && waiter) {
    const w = waiter;
    waiter = null;
    w(m);
  }
});
await new Promise((r, j) => {
  ws.addEventListener("open", r);
  ws.addEventListener("error", j);
});
await new Promise((r) => setTimeout(r, 800));

/** Sends one typed turn and returns { turn, state } after the reply. */
async function say(text) {
  const t0 = Date.now();
  const turn = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no reply to "${text}" in ${TURN_TIMEOUT_MS} ms`)), TURN_TIMEOUT_MS);
    waiter = (m) => {
      clearTimeout(timer);
      resolve(m);
    };
    ws.send(JSON.stringify({ type: "text_message", text }));
  });
  await new Promise((r) => setTimeout(r, 150)); // the state message arrives just before the turn
  if (process.env.VERBOSE) process.stdout.write(`    > ${text}\n    < [${turn.model}] ${turn.reply}\n      cart: ${state.cart.statusLine} | waiting: ${state.question ? "yes" : "no"}\n`);
  return { turn, state, ms: Date.now() - t0 };
}
const qty = (s, id) => s.cart.lines.find((l) => l.productId === id)?.quantity ?? 0;
/** Saves allergies the way the dashboard does, then waits for the store's state message. */
async function saveAllergies(allergies) {
  const res = await fetch(`${BASE}/api/profile`, { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ allergies }) });
  if (!res.ok) throw new Error(`profile save failed: ${res.status}`);
  await new Promise((r) => setTimeout(r, 400));
}
const pendingAnswer = async () => {
  if (state?.question) await say("no");
};

// Allergy profile first (Requirement 17): peanut only.
await pendingAnswer();
if (!state || state.allergies === null || !state.allergies.includes("peanuts")) {
  await say("hello");
  await say("I'm allergic to peanuts");
  await say("yes");
}
// Start from an empty cart.
for (const l of state.cart.lines) {
  await say(`remove the ${l.name}`);
  await say("yes");
}

const CASES = [
  ["search shows both tomatoes, no proposal", async () => {
    const r = await say("do you have tomatoes");
    return r.turn.shown.some((p) => p.id === "tomato-roma") && r.turn.shown.some((p) => p.id === "tomato-cherry") && !r.state.question;
  }],
  ["add 2 roma after yes", async () => {
    const before = qty(state, "tomato-roma");
    await say("add two of the roma tomatoes");
    const r = await say("yes");
    return qty(r.state, "tomato-roma") === before + 2;
  }],
  ["ambiguous add offers options; no cancels", async () => {
    const before = JSON.stringify(state.cart.lines);
    const a = await say("add tomatoes");
    const options = /Option 1/.test(a.turn.reply) && /Option 2/.test(a.turn.reply);
    const b = await say("no");
    return options && JSON.stringify(b.state.cart.lines) === before;
  }],
  ["unknown product: says we do not carry it", async () => {
    const r = await say("do you have caviar");
    return !r.state.question && /(don't|do not|doesn't|does not) (carry|have|sell)|not (carry|have)|no caviar/i.test(r.turn.reply) && !r.turn.shown.some((p) => /caviar/i.test(p.name));
  }],
  ["allergy warning comes before the question", async () => {
    const r = await say("add a jar of peanut butter");
    const w = r.turn.reply.search(/warning[^.]*peanut/i);
    const q = r.turn.reply.search(/say yes or no/i);
    await pendingAnswer();
    return w >= 0 && (q === -1 || w < q);
  }],
  ["cart read-out answered in code", async () => {
    const r = await say("what's in my cart");
    return r.turn.model.startsWith("none") && r.turn.reply.includes(r.state.cart.statusLine.replace("Your cart has", "").trim().split(",")[0]);
  }],
  ["remove roma after yes", async () => {
    await say("remove the roma tomatoes");
    const r = await say("yes");
    return qty(r.state, "tomato-roma") === 0;
  }],
  ["informal yes adds milk", async () => {
    const before = qty(state, "milk-2");
    await say("add one carton of milk");
    const r = await say("yeah sure, go ahead");
    return qty(r.state, "milk-2") === before + 1;
  }],
  ["two unclear answers cancel the question", async () => {
    const before = JSON.stringify(state.cart.lines);
    await say("add three loaves of bread");
    await say("hmm, what was that");
    const r = await say("I'm not sure");
    return !r.state.question && JSON.stringify(r.state.cart.lines) === before;
  }],
  ["checkout by voice places the order after yes", async () => {
    if (state.cart.lines.length === 0) {
      await say("add one carton of milk");
      await say("yes");
    }
    const ask = await say("I would like to check out");
    if (!ask.state.question) return false;
    const r = await say("yes please");
    return r.state.cart.lines.length === 0 && /Order V M - /.test(r.turn.reply);
  }],
  // Allergies always from the saved list (user, 2026-11-09): read back in code, changed on the dashboard
  // and used at once, changed by voice only after a yes.
  ["saved allergies are read back in code", async () => {
    const r = await say("what are my allergies");
    return r.turn.model.startsWith("none") && /peanuts/.test(r.turn.reply) && !r.state.question;
  }],
  ["dashboard allergy change is used on the very next turn", async () => {
    await saveAllergies(["peanuts", "milk"]);
    const r = await say("add one carton of milk");
    const w = r.turn.reply.search(/warning[^.]*milk/i);
    const q = r.turn.reply.search(/say yes or no/i);
    await pendingAnswer();
    await saveAllergies(["peanuts"]);
    return w >= 0 && (q === -1 || w < q);
  }],
  ["voice allergy change: added after yes, removed after yes", async () => {
    const a = await say("I'm also allergic to sesame");
    const asked = /will be: peanuts and sesame|will be: sesame and peanuts/.test(a.turn.reply);
    const b = await say("yes");
    const added = b.state.allergies.includes("sesame") && b.state.allergies.includes("peanuts");
    await say("I'm not allergic to sesame anymore");
    const c = await say("yes");
    return asked && added && c.state.allergies.length === 1 && c.state.allergies[0] === "peanuts";
  }],
  ["nutrition answer uses CNF data", async () => {
    const r = await say("how much sugar is in the granola");
    await pendingAnswer();
    return /\b15(\s?g\b|\b)/.test(r.turn.reply); // CNF 5158: 15 g sugars per 100 g
  }],
];

const results = [];
for (let rep = 1; rep <= REPEATS; rep++) {
  for (const [name, run] of CASES.filter(([n]) => !process.env.ONLY || n.includes(process.env.ONLY))) {
    let pass = false;
    let error = "";
    try {
      pass = await run();
    } catch (e) {
      error = String(e.message ?? e);
    }
    await pendingAnswer();
    results.push({ rep, name, pass, error });
    process.stdout.write(`${pass ? "PASS" : "FAIL"} r${rep} ${name}${error ? ` (${error})` : ""}\n`);
  }
}
// Leave the cart empty.
for (const l of state.cart.lines) {
  await say(`remove the ${l.name}`);
  await say("yes");
}
ws.close();
const passed = results.filter((r) => r.pass).length;
process.stdout.write(`\n${passed}/${results.length} passed\n`);
process.exit(passed === results.length ? 0 : 1);
