/**
 * The AI provider is one global system setting (`system_settings.ai_provider`)
 * shared by every company, so only a Developer may switch it. A tenant Admin or
 * Owner must not change which AI vendor other companies' data is sent to.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const providerSetting = async (w: FactoryWorld) =>
  (await w.q<{ value: string }>(`SELECT value FROM system_settings WHERE key = 'ai_provider'`))[0]?.value ?? null;

describe("AI provider changes", () => {
  it.each(["Admin", "Owner"])("refuses a tenant %s and leaves the global setting alone", (role) =>
    withFactoryWorld(async (w) => {
      const agent = await w.agentFor(role);
      const before = await providerSetting(w);
      const res = await agent.patch("/api/chatbot/provider").send({ provider: before === "grok" ? "gemini" : "grok" });
      expect(res.status).toBe(403);
      expect(res.body.message).toBe("Only a Developer can change the AI provider");
      expect(await providerSetting(w)).toBe(before);
      expect((await agent.get("/api/chatbot/status")).body.canChangeProvider).toBe(false);
    })
  );

  it("lets a Developer switch it for every company", () =>
    withFactoryWorld(async (w) => {
      const developer = await w.agentFor("Developer");
      const target = (await providerSetting(w)) === "grok" ? "chatgpt" : "grok";
      const res = await developer.patch("/api/chatbot/provider").send({ provider: target });
      expect(res.status).toBe(200);
      expect(await providerSetting(w)).toBe(target);
      expect((await developer.get("/api/chatbot/status")).body.canChangeProvider).toBe(true);
    }));
});
