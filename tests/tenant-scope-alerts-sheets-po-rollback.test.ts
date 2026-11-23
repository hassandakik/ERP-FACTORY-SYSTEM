/**
 * Company scoping on four routes, through the real app, one rolled-back
 * transaction per test:
 * - PATCH /api/live-spreadsheets/:id (server/routes/admin/import-export/spreadsheets.ts)
 * - POST /api/factory/alerts/:id/read and /generate (server/routes/factory-intelligence/alerts.ts)
 * - POST /api/admin/po-supplier-reconciliation[/rollback]
 *   (server/routes/admin/poSupplierReconciliationRoutes.ts and its Part1 sibling)
 *
 * Pinned: a request can never name, move data into, or reach another company's
 * rows; the same-company path still works.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const otherCompany = (w: FactoryWorld, suffix: string, parentId: number | null = null) =>
  w.one(
    `INSERT INTO companies (code, name, company_type, base_currency, parent_company_id)
     VALUES ($1::varchar, $1::text, 'factory', 'USD', $2) RETURNING id`,
    [`${w.tag}${suffix}`, parentId]
  );

const sheet = (w: FactoryWorld, companyId: number, name: string) =>
  w.one(
    `INSERT INTO live_spreadsheets (company_id, name, url) VALUES ($1, $2, 'https://example.test/s') RETURNING id`,
    [companyId, name]
  );

describe("PATCH /api/live-spreadsheets/:id", () => {
  it("refuses a body companyId and another company's sheet; edits its own", async () => {
    await withFactoryWorld(async (w) => {
      const other = await otherCompany(w, "B");
      const own = await sheet(w, w.companyId, "Own");
      const foreign = await sheet(w, other, "Foreign");

      // The global company-scope stage refuses a companyId other than the session's.
      const moved = await w.agent.patch(`/api/live-spreadsheets/${own}`).send({ name: "Moved", companyId: other });
      expect([moved.status, moved.body.code]).toEqual([403, "CROSS_COMPANY_ACCESS_DENIED"]);

      const foreignEdit = await w.agent.patch(`/api/live-spreadsheets/${foreign}`).send({ name: "Hijacked" });
      expect(foreignEdit.status).toBe(404);

      // The session company's own id is accepted and changes nothing.
      const ok = await w.agent.patch(`/api/live-spreadsheets/${own}`).send({ name: "Renamed", companyId: w.companyId });
      expect(ok.status).toBe(200);
      expect(ok.body).toMatchObject({ id: own, name: "Renamed", companyId: w.companyId });

      const rows = await w.q(
        `SELECT id, company_id, name FROM live_spreadsheets WHERE id = ANY($1::int[]) ORDER BY id`,
        [[own, foreign]]
      );
      expect(rows).toEqual([
        { id: own, company_id: w.companyId, name: "Renamed" },
        { id: foreign, company_id: other, name: "Foreign" },
      ]);
    });
  });
});

// The Alerts page (factory/intelligence/alerts) is Developer-only.
describe("factory alerts", () => {
  const alert = (w: FactoryWorld, companyId: number) =>
    w.one(`INSERT INTO factory_alerts (company_id, type, title) VALUES ($1, 'TEST', 'Alert') RETURNING id`, [
      companyId,
    ]);

  it("marks only the session company's alert read", async () => {
    await withFactoryWorld(async (w) => {
      await w.setRole("Developer");
      const other = await otherCompany(w, "B");
      const foreign = await alert(w, other);
      const own = await alert(w, w.companyId);

      const denied = await w.agent.post(`/api/factory/alerts/${foreign}/read`).send({ companyId: other });
      expect([denied.status, denied.body.code]).toEqual([403, "CROSS_COMPANY_ACCESS_DENIED"]);
      const plain = await w.agent.post(`/api/factory/alerts/${foreign}/read`);
      expect(plain.status).toBe(404);
      expect(await w.q(`SELECT is_read FROM factory_alerts WHERE id = $1`, [foreign])).toEqual([{ is_read: false }]);

      const ok = await w.agent.post(`/api/factory/alerts/${own}/read`);
      expect(ok.status).toBe(200);
      expect(ok.body).toMatchObject({ id: own, isRead: true });
    });
  });

  it("generates alerts only for the session company", async () => {
    await withFactoryWorld(async (w) => {
      await w.setRole("Developer");
      const other = await otherCompany(w, "B");
      const workerFor = (companyId: number, code: string) =>
        w.q(
          `INSERT INTO factory_workers (company_id, full_name, active, contract_end_date)
           VALUES ($1, $2, TRUE, CURRENT_DATE + 5)`,
          [companyId, `Expiring ${w.tag}${code}`]
        );
      await workerFor(other, "WB");
      await workerFor(w.companyId, "WA");

      const denied = await w.agent.post("/api/factory/alerts/generate").send({ companyId: other });
      expect([denied.status, denied.body.code]).toEqual([403, "CROSS_COMPANY_ACCESS_DENIED"]);
      expect(await w.q(`SELECT id FROM factory_alerts WHERE company_id = $1`, [other])).toEqual([]);

      const res = await w.agent.post("/api/factory/alerts/generate").send({ companyId: w.companyId });
      expect(res.status).toBe(200);
      expect(res.body.newAlerts).toBeGreaterThanOrEqual(1);

      expect(await w.q(`SELECT id FROM factory_alerts WHERE company_id = $1`, [other])).toEqual([]);
      const own = await w.q(`SELECT type FROM factory_alerts WHERE company_id = $1`, [w.companyId]);
      expect(own).toContainEqual({ type: "CONTRACT_EXPIRING" });
    });
  });
});

describe("PO supplier reconciliation and rollback", () => {
  const reconVoucher = async (w: FactoryWorld, companyId: number, suffix: string) => {
    const voucherId = await w.one(
      `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, description)
       VALUES ($1, $2, 'Journal', '2026-06-01', '10', 'recon') RETURNING id`,
      [companyId, `RECON-PO-${w.tag}${suffix}`]
    );
    return voucherId;
  };

  it("refuses a company the user cannot access", async () => {
    await withFactoryWorld(async (w) => {
      const other = await otherCompany(w, "B");
      const theirs = await reconVoucher(w, other, "B");
      const res = await w.agent.post("/api/admin/po-supplier-reconciliation/rollback").send({
        companyId: other,
        apply: true,
      });
      expect(res.status).toBe(403);
      expect(await w.q(`SELECT deleted_at FROM vouchers WHERE id = $1`, [theirs])).toEqual([{ deleted_at: null }]);
    });
  });

  it("leaves an inaccessible child of the selected parent untouched; covers an accessible one", async () => {
    await withFactoryWorld(async (w) => {
      const hidden = await otherCompany(w, "CH", w.companyId);
      const shared = await otherCompany(w, "CS", w.companyId);
      await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')`, [
        w.userId,
        shared,
      ]);
      const own = await reconVoucher(w, w.companyId, "A");
      const hiddenVoucher = await reconVoucher(w, hidden, "H");
      const sharedVoucher = await reconVoucher(w, shared, "S");

      const reconcile = await w.agent.post("/api/admin/po-supplier-reconciliation").send({});
      expect(reconcile.status).toBe(200);
      expect(reconcile.body.companies).toEqual([w.companyId, shared]);

      const dry = await w.agent.post("/api/admin/po-supplier-reconciliation/rollback").send({});
      expect(dry.status).toBe(200);
      expect(dry.body).toMatchObject({ dryRun: true, companies: [w.companyId, shared], generatedVouchers: 2 });

      const applied = await w.agent.post("/api/admin/po-supplier-reconciliation/rollback").send({ apply: true });
      expect(applied.status).toBe(200);
      expect(applied.body).toMatchObject({ dryRun: false, removedGeneratedVouchers: 2 });

      const state = await w.q<{ id: number; retired: boolean }>(
        `SELECT id, deleted_at IS NOT NULL AS retired FROM vouchers WHERE id = ANY($1::int[]) ORDER BY id`,
        [[own, hiddenVoucher, sharedVoucher]]
      );
      expect(state).toEqual([
        { id: own, retired: true },
        { id: hiddenVoucher, retired: false },
        { id: sharedVoucher, retired: true },
      ]);
    });
  });
});
