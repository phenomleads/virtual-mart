// Worker tests for store assistant conversation persistence (cleared on order) and explicit cart status lines.
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { TEST_SITE_PASSWORD } from "./apply-migrations";

async function signInCookie(username: string): Promise<string> {
  const res = await exports.default.fetch("https://example.com/api/login", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "10.0.0.2" },
    body: JSON.stringify({ username, password: TEST_SITE_PASSWORD }),
  });
  expect(res.status).toBe(200);
  const raw = res.headers.get("set-cookie") ?? "";
  return raw.split(";")[0] ?? "";
}

async function openAgentSocket(username: string, cookie: string): Promise<{ ws: WebSocket; initialState: Record<string, unknown> }> {
  const upgrade = await exports.default.fetch(`https://example.com/agents/shopper-agent/${username}`, {
    headers: { cookie, upgrade: "websocket" },
  });
  expect(upgrade.status).toBe(101);
  const ws = upgrade.webSocket;
  if (!ws) throw new Error("Expected WebSocket upgrade");
  ws.accept();
  const initialState = await waitForMessage(ws, (m) => m.type === "vm_state");
  return { ws, initialState };
}

function waitForMessage(ws: WebSocket, predicate: (msg: Record<string, unknown>) => boolean, timeoutMs = 5_000): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.removeEventListener("message", onMessage);
      reject(new Error("Timed out waiting for matching WebSocket message"));
    }, timeoutMs);
    const onMessage = (ev: MessageEvent) => {
      if (typeof ev.data !== "string") return;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(ev.data) as Record<string, unknown>;
      } catch {
        return;
      }
      if (predicate(parsed)) {
        clearTimeout(timer);
        ws.removeEventListener("message", onMessage);
        resolve(parsed);
      }
    };
    ws.addEventListener("message", onMessage);
  });
}

describe("ShopperAgent chat history persistence and cart status announcements", () => {
  it("persists store assistant chat across reconnects and clears it when an order is placed", async () => {
    const username = "chathist1";
    const cookie = await signInCookie(username);

    // Save allergies first so code-handled turns don't trigger the first-time allergy question.
    const profRes = await exports.default.fetch("https://example.com/api/profile", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ allergies: [] }),
    });
    expect(profRes.status).toBe(200);

    // First connection: empty conversation, send two code-handled turns (no AI binding needed).
    const first = await openAgentSocket(username, cookie);
    expect(first.initialState.conversation).toEqual([]);

    const turn1 = waitForMessage(first.ws, (m) => m.type === "vm_turn" && m.heard === "what's in my cart");
    first.ws.send(JSON.stringify({ type: "text_message", text: "what's in my cart" }));
    await turn1;

    const turn2 = waitForMessage(first.ws, (m) => m.type === "vm_turn" && m.heard === "what are my allergies");
    first.ws.send(JSON.stringify({ type: "text_message", text: "what are my allergies" }));
    await turn2;
    first.ws.close();

    // Reconnect (simulating Dashboard -> Store navigation): previous conversation is hydrated in vm_state.
    const second = await openAgentSocket(username, cookie);
    expect(second.initialState.conversation).toEqual([
      { role: "shopper", text: "what's in my cart" },
      { role: "assistant", text: "Your cart is empty." },
      { role: "shopper", text: "what are my allergies" },
      {
        role: "assistant",
        text: "You have no food allergies saved. I check every product against them. To change them, say for example: I'm allergic to milk, or use your dashboard.",
      },
    ]);

    // Add an item: attempting to order BEFORE saving a delivery address is refused on the server.
    const cartAdded = waitForMessage(second.ws, (m) => m.type === "vm_status");
    second.ws.send(JSON.stringify({ type: "cart_set", productId: "tomato-roma", quantity: 1 }));
    await cartAdded;

    const noAddrRefused = waitForMessage(second.ws, (m) => m.type === "vm_refused" && m.reason === "order_refused");
    second.ws.send(JSON.stringify({ type: "place_order", delivery: { kind: "alone" }, payment: "on_delivery" }));
    const refusedMsg = await noAddrRefused;
    expect(refusedMsg.message).toMatch(/Save your delivery address/);

    // Save a Toronto delivery address, then place the order: conversation clears to [] and order records the address.
    const addrRes = await exports.default.fetch("https://example.com/api/profile/address", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ city: "toronto", street: "123 Queen St W, Apt 4B", postalCode: "M5H" }),
    });
    expect(addrRes.status).toBe(200);
    const addrBody = (await addrRes.json()) as { ok: true; address: { hubCode: string; postalCode: string } };
    expect(addrBody.address).toMatchObject({ hubCode: "M5V", postalCode: "M5H" });

    const clearedState = waitForMessage(second.ws, (m) => m.type === "vm_state" && Array.isArray(m.conversation) && m.conversation.length === 0);
    const ordered = waitForMessage(second.ws, (m) => m.type === "vm_order");
    second.ws.send(JSON.stringify({ type: "place_order", delivery: { kind: "alone" }, payment: "on_delivery" }));
    const [, orderEvent] = await Promise.all([clearedState, ordered]);
    expect((orderEvent.order as { address?: { street: string; hubCode: string } }).address).toMatchObject({
      street: "123 Queen St W, Apt 4B",
      hubCode: "M5V",
    });
    second.ws.close();

    const third = await openAgentSocket(username, cookie);
    expect(third.initialState.conversation).toEqual([]);
    third.ws.close();
  });

  it("places an order for a shopper who never talked to the store assistant (no voice table yet)", async () => {
    // Bug 2026-11-30: placing an order deleted from cf_voice_messages, which the voice mixin creates only on the
    // first turn, so a new shopper who only clicked got no reply and the page stayed on "Placing your order...".
    const username = "neverspoke1";
    const cookie = await signInCookie(username);
    const profRes = await exports.default.fetch("https://example.com/api/profile", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ allergies: [] }),
    });
    expect(profRes.status).toBe(200);
    const addrRes = await exports.default.fetch("https://example.com/api/profile/address", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ city: "toronto", street: "1 Front St W", postalCode: "M5H" }),
    });
    expect(addrRes.status).toBe(200);

    const { ws } = await openAgentSocket(username, cookie);
    const added = waitForMessage(ws, (m) => m.type === "vm_status");
    ws.send(JSON.stringify({ type: "cart_set", productId: "tomato-roma", quantity: 1 }));
    await added;

    const ordered = waitForMessage(ws, (m) => m.type === "vm_order" || m.type === "vm_refused");
    ws.send(JSON.stringify({ type: "place_order", delivery: { kind: "alone" }, payment: "on_delivery" }));
    const reply = await ordered;
    expect(reply.type).toBe("vm_order");
    ws.close();

    const ordersRes = await exports.default.fetch("https://example.com/api/orders", { headers: { cookie } });
    expect(ordersRes.status).toBe(200);
    const orders = (await ordersRes.json()) as { orders: { id: string; delivery: { kind: string } }[] };
    expect(orders.orders).toHaveLength(1);
    expect(orders.orders[0]?.id).toBe((reply.order as { id: string }).id);
    expect(orders.orders[0]?.delivery.kind).toBe("alone");
  });

  it("announces explicit Added and Removed actions on cart_set changes", async () => {
    const username = "cartannounce1";
    const cookie = await signInCookie(username);
    const { ws } = await openAgentSocket(username, cookie);

    const s1 = waitForMessage(ws, (m) => m.type === "vm_status");
    ws.send(JSON.stringify({ type: "cart_set", productId: "tomato-roma", quantity: 1 }));
    expect((await s1).text).toMatch(/^Added 1 Roma Tomatoes\. Roma Tomatoes: 1\. Your cart has 1 item/);

    const s2 = waitForMessage(ws, (m) => m.type === "vm_status");
    ws.send(JSON.stringify({ type: "cart_set", productId: "tomato-roma", quantity: 2 }));
    expect((await s2).text).toMatch(/^Added 1 Roma Tomatoes\. Roma Tomatoes: 2\. Your cart has 2 items/);

    const s3 = waitForMessage(ws, (m) => m.type === "vm_status");
    ws.send(JSON.stringify({ type: "cart_set", productId: "tomato-roma", quantity: 1 }));
    expect((await s3).text).toMatch(/^Removed 1 Roma Tomatoes\. Roma Tomatoes: 1\. Your cart has 1 item/);

    const s4 = waitForMessage(ws, (m) => m.type === "vm_status");
    ws.send(JSON.stringify({ type: "cart_set", productId: "tomato-roma", quantity: 0 }));
    expect((await s4).text).toMatch(/^Removed Roma Tomatoes from your cart\. Your cart has 0 items/);

    ws.close();
  });
});
