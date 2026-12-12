import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function deny(w: FactoryWorld, role: string) {
  await w.q(
    `INSERT INTO role_feature_permissions (company_id, role, feature_key, enabled)
     VALUES ($1, $2, 'page_sales_report', false)
     ON CONFLICT (company_id, role, feature_key) DO UPDATE SET enabled = false`,
    [w.companyId, role]
  );
}

const scope = { profile: "offline-pages", startDate: "2026-12-01", endDate: "2026-12-11", limit: 25 };

describe("offline Sales Detail coherent pages", () => {
  it("returns one complete active-company snapshot for exact authorized filters", () =>
    withFactoryWorld(async (w) => {
      const response = await (await w.agentFor("Manager")).get("/api/reports/stock-in-sales/detail").query(scope);
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        basisVersion: "offline-sales-detail-pages-v1",
        companyId: w.companyId,
        complete: true,
        scope: { startDate: scope.startDate, endDate: scope.endDate, locationIds: [w.locationId], stockGroupIds: [], pageSize: 25 },
      });
      expect(response.body.revision).toMatch(/^[a-f0-9]{64}$/);
      expect(response.body.stockInPages).toHaveLength(1);
      expect(response.body.stockOutPages).toHaveLength(1);
      expect(response.body.stockInPages[0]).toMatchObject({ page: 1, limit: 25, total: 0, totalPages: 1, truncated: false, rows: [] });
      expect(response.body.stockOutPages[0]).toMatchObject({ page: 1, limit: 25, total: 0, totalPages: 1, truncated: false, rows: [] });
    }));

  it("rejects unsupported variants, POS, and roles without the existing Sales Report permission", () =>
    withFactoryWorld(async (w) => {
      expect((await w.agent.get("/api/reports/stock-in-sales/detail").query({ ...scope, exportAll: true })).status).toBe(400);
      expect((await w.agent.get("/api/reports/stock-in-sales/detail").query({ ...scope, limit: 250 })).status).toBe(400);
      expect((await (await w.agentFor("POS")).get("/api/reports/stock-in-sales/detail").query(scope)).status).toBe(403);
      await deny(w, "Normal User");
      expect((await (await w.agentFor("Normal User")).get("/api/reports/stock-in-sales/detail").query(scope)).status).toBe(403);
    }));
});
