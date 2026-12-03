// Worker test for voice theme commands through ShopperAgent (Task 5.8, Requirements 10.4, 10.5).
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

describe("voice theme commands through ShopperAgent (Task 5.8, Requirements 10.4, 10.5)", () => {
  it("switches to light mode in code (no model call) and reports already on when repeated", async () => {
    const username = "themeuser1";
    const cookie = await signInCookie(username);

    const upgrade = await exports.default.fetch(
      `https://example.com/agents/shopper-agent/${username}`,
      {
        headers: {
          cookie,
          upgrade: "websocket",
        },
      },
    );
    expect(upgrade.status).toBe(101);
    const ws = upgrade.webSocket;
    expect(ws).toBeDefined();
    if (!ws) return;
    ws.accept();

    const received: Record<string, unknown>[] = [];
    ws.addEventListener("message", (ev: MessageEvent) => {
      if (typeof ev.data !== "string") return;
      try {
        received.push(JSON.parse(ev.data) as Record<string, unknown>);
      } catch {
        // ignore
      }
    });

    // Report initial dark theme in ptt_mode
    ws.send(JSON.stringify({ type: "ptt_mode", mode: "hold", theme: "dark" }));

    // 1. Say "switch to light mode": expect vm_theme { theme: "light" } and vm_turn with model "none (code)".
    const turn1Promise = waitForMessage(ws, (m) => m.type === "vm_turn" && m.heard === "switch to light mode");
    ws.send(JSON.stringify({ type: "text_message", text: "switch to light mode" }));
    const turn1 = await turn1Promise;
    expect(turn1.model).toBe("none (code)");
    expect(turn1.reply).toBe("Light mode on.");
    const themeMsgs1 = received.filter((m) => m.type === "vm_theme");
    expect(themeMsgs1).toEqual([{ type: "vm_theme", theme: "light" }]);

    // 2. Ask for light mode again while already on light mode: no new vm_theme, reply "Light mode is already on".
    const turn2Promise = waitForMessage(ws, (m) => m.type === "vm_turn" && m.heard === "please use light mode");
    ws.send(JSON.stringify({ type: "text_message", text: "please use light mode" }));
    const turn2 = await turn2Promise;
    expect(turn2.model).toBe("none (code)");
    expect(turn2.reply).toBe("Light mode is already on");
    const themeMsgs2 = received.filter((m) => m.type === "vm_theme");
    expect(themeMsgs2).toHaveLength(1);

    ws.close();
  });
});
