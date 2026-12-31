import { describe, expect, it } from "vitest";
import { CONNECTOR_VERSION } from "../server/services/hmdConnector/connectorVersion";
import { limitConcurrency } from "../server/services/hmdConnector/live/limitConcurrency";
import { connectorForcedOff, readLiveConnectorConfig } from "../server/services/hmdConnector/live/liveConfig";
import { liveOperations, liveRegistry } from "../server/services/hmdConnector/live/liveRegistry";
import installed from "../node_modules/hmd-system-connector/package.json";

const RENDER = { RENDER_EXTERNAL_URL: "https://erp.example.invalid" };

describe("live connector settings", () => {
  it("uses the public address of the site and stays away without one", () => {
    expect(readLiveConnectorConfig({})).toBeNull();
    expect(readLiveConnectorConfig(RENDER)?.issuer).toBe("https://erp.example.invalid");
    const own = { ...RENDER, HMD_CONNECTOR_PUBLIC_URL: "https://ai.example.invalid" };
    expect(readLiveConnectorConfig(own)?.issuer).toBe("https://ai.example.invalid");
    for (const wrong of [
      "http://erp.example.invalid",
      "https://erp.example.invalid/",
      "https://erp.example.invalid/mcp",
    ])
      expect(() => readLiveConnectorConfig({ HMD_CONNECTOR_PUBLIC_URL: wrong })).toThrow("live_public_address");
  });

  it("knows Claude, and ChatGPT only with the callback it shows", () => {
    const ids = (env: NodeJS.ProcessEnv) => readLiveConnectorConfig(env)?.clients.map((client) => client.clientId);
    expect(ids(RENDER)).toEqual(["claude"]);
    const callback = "https://chatgpt.com/connector/oauth/abc_123";
    expect(ids({ ...RENDER, HMD_CONNECTOR_CHATGPT_CALLBACK_URL: callback })).toEqual(["claude", "chatgpt"]);
    const wrong = { ...RENDER, HMD_CONNECTOR_CHATGPT_CALLBACK_URL: "https://attacker.invalid/callback" };
    expect(() => readLiveConnectorConfig(wrong)).toThrow("live_chatgpt_callback");
  });

  it("has an emergency stop, and names the installed package", () => {
    expect(connectorForcedOff({})).toBe(false);
    expect(connectorForcedOff({ HMD_CONNECTOR_DISABLED: "1" })).toBe(true);
    expect(CONNECTOR_VERSION).toBe(installed.version);
  });

  it("offers views and nothing that writes, previews or exports", () => {
    const { tools } = liveRegistry();
    expect(tools).toHaveLength(liveOperations.length);
    expect(tools.every(({ operation }) => operation.risk === "read" && operation.action === "view")).toBe(true);
  });
});

describe("limitConcurrency", () => {
  it("never runs more than the limit, keeps the order and survives a failure", async () => {
    const run = limitConcurrency(2);
    const started: number[] = [];
    let running = 0,
      most = 0;
    const task = (id: number) => async () => {
      started.push(id);
      most = Math.max(most, (running += 1));
      await new Promise((resolve) => setImmediate(resolve));
      running -= 1;
      if (id === 1) throw new Error("synthetic");
      return id;
    };
    const results = await Promise.allSettled([0, 1, 2, 3, 4].map((id) => run(task(id))));
    expect(results.map((result) => result.status)).toEqual([
      "fulfilled",
      "rejected",
      "fulfilled",
      "fulfilled",
      "fulfilled",
    ]);
    expect(started).toEqual([0, 1, 2, 3, 4]);
    expect(most).toBe(2);
    expect(await run(task(5))).toBe(5);
  });
});
