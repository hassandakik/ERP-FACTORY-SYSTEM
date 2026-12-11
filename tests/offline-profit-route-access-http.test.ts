import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function denyRole(w: FactoryWorld, role: string, permission: string) {
  await w.q(
    `INSERT INTO role_feature_permissions (company_id, role, feature_key, enabled)
     VALUES ($1, $2, $3, false)
     ON CONFLICT (company_id, role, feature_key) DO UPDATE SET enabled = false`,
    [w.companyId, role, permission]
  );
}

describe("offline profit source HTTP authorization", () => {
  it("keeps the newly prepared Net Position summary identical to the live Zambia ERP result", () =>
    withFactoryWorld(async (w) => {
      await w.q(
        `UPDATE companies SET company_type = 'erp', name = 'Synthetic Zambia', base_currency = 'USD' WHERE id = $1`,
        [w.companyId]
      );
      const actor = await w.agentFor("Manager");
      const query = { currency: "USD", toDate: "2026-12-11" };
      const live = await actor.get("/api/stats/net-profit").query({ toDate: query.toDate });
      const prepared = await actor
        .get("/api/offline-reports/net-position-summary")
        .set("X-ERP-Offline-Read", "1")
        .query(query);
      expect(live.status).toBe(200);
      expect(prepared.status).toBe(200);
      expect(prepared.body).toMatchObject({
        basisVersion: "net-position-canonical-v3-3868",
        companyId: w.companyId,
        currency: "USD",
        asOf: query.toDate,
        forUsTotal: live.body.forUsTotal,
        onUsTotal: live.body.onUsTotal,
        netPosition: live.body.netPosition,
        netPositionLabel: live.body.netPositionLabel,
      });
      expect(prepared.body).not.toHaveProperty("forUs");
      expect(prepared.body).not.toHaveProperty("onUs");
    }));

  it("binds the canonical net-profit statement to analytics, a non-POS actor, and the active company", () =>
    withFactoryWorld(async (w) => {
      const allowedActor = await w.agentFor("Manager");
      const allowed = await allowedActor
        .get("/api/reports/net-profit-statement")
        .query({ startDate: "2026-01-01", endDate: "2026-12-31" });
      expect(allowed.status).toBe(200);

      const otherCompany = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency)
         VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
        [`${w.tag}OTHER`]
      );
      expect(
        (
          await allowedActor
            .get("/api/reports/net-profit-statement")
            .query({ companyId: otherCompany, startDate: "2026-01-01", endDate: "2026-12-31" })
        ).status
      ).toBe(403);

      await denyRole(w, "Normal User", "mod_analytics");
      const deniedActor = await w.agentFor("Normal User");
      expect((await deniedActor.get("/api/reports/net-profit-statement")).status).toBe(403);
    }));

  it("requires both analytics and the existing Sales Report page permission for supplier profit", () =>
    withFactoryWorld(async (w) => {
      const allowedActor = await w.agentFor("Manager");
      expect((await allowedActor.get("/api/supplier-profit-reconciliation/options")).status).toBe(200);
      await denyRole(w, "Normal User", "page_sales_report");
      const deniedActor = await w.agentFor("Normal User");
      expect((await deniedActor.get("/api/supplier-profit-reconciliation/options")).status).toBe(403);
    }));

  it("requires both permissions for live Sales Comparison and rejects POS actors", () =>
    withFactoryWorld(async (w) => {
      const allowedActor = await w.agentFor("Manager");
      expect((await allowedActor.get("/api/dashboard/sales-report-comparison")).status).toBe(200);
      await denyRole(w, "Normal User", "page_sales_report");
      const deniedActor = await w.agentFor("Normal User");
      expect((await deniedActor.get("/api/dashboard/sales-report-comparison")).status).toBe(403);
    }));

  it("rejects POS actors before any profit source is read", () =>
    withFactoryWorld(async (w) => {
      const pos = await w.agentFor("POS");
      expect((await pos.get("/api/reports/net-profit-statement")).status).toBe(403);
      expect((await pos.get("/api/supplier-profit-reconciliation/options")).status).toBe(403);
      expect((await pos.get("/api/dashboard/sales-report-comparison")).status).toBe(403);
    }));
});
