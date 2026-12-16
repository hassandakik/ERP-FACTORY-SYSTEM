import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("offline Sales Summary exact projection", () => {
  it("rejects missing, duplicate, malformed-calendar, unknown and unsupported scope", () =>
    withFactoryWorld(async (w) => {
      const path = "/api/offline-reports/sales-summary";
      expect((await w.agent.get(path)).status).toBe(400);
      expect((await w.agent.get(`${path}?startDate=2026-02-30&endDate=2026-03-01`)).status).toBe(400);
      expect((await w.agent.get(`${path}?startDate=2026-01-01&startDate=2026-01-02&endDate=2026-01-31`)).status).toBe(400);
      expect((await w.agent.get(`${path}?startDate=2026-01-01&endDate=2026-01-31&unknown=1`)).status).toBe(400);
      expect((await w.agent.get(`${path}?startDate=2026-01-01&endDate=2026-01-31&grouping=weekly`)).status).toBe(400);
      expect((await w.agent.get(`${path}?startDate=2026-01-01&endDate=2026-01-31&mergeView=maybe`)).status).toBe(400);
    }));

  it("requires the existing Analytics and Sales Report permissions and rejects POS", () =>
    withFactoryWorld(async (w) => {
      const path = "/api/offline-reports/sales-summary?startDate=2026-01-01&endDate=2026-01-31&grouping=daily&mergeView=false&profitFilter=all";
      expect((await w.agent.get(path)).status).toBe(200);
      expect((await (await w.agentFor("Normal User")).get(path)).status).toBe(403);
      expect((await (await w.agentFor("POS")).get(path)).status).toBe(403);
    }));
});
