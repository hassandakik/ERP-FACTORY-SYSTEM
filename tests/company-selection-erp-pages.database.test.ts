/**
 * ERP addresses follow the company open in ERP even while the same login has a Factory
 * company remembered from another tab. Over HTTP in a rolled-back world: the Factory
 * company's rows stay unseen and untouched.
 */
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { openErpCompany } from "./helpers/openErpCompany";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ok } from "./helpers/routeReplies";

const pin = (accountName: string) => ({ accountId: "A-1", accountType: "ledger", accountName });

async function stockItem(w: FactoryWorld, company_id: number, code: string) {
  return rowInserter(w.one)("stock_items", { company_id, code: `${w.tag}${code}`, name: code, uom: "PCS" });
}

describe("ERP pages with a Factory company remembered from another tab", () => {
  it("keep pinned snapshot, freight and agent accounts apart", () =>
    withFactoryWorld(async (w) => {
      const erpId = await openErpCompany(w);
      for (const url of ["/api/snapshot-pinned-accounts/supplier", "/api/freight-accounts", "/api/agent-accounts"]) {
        expect(await ok(w, "post", url, pin("ERP pin"))).toMatchObject({ companyId: erpId, accountName: "ERP pin" });
        expect(await ok(w, "get", url)).toEqual([expect.objectContaining({ companyId: erpId })]);
      }

      expect(await ok(w, "get", "/api/factory/agents/pinned")).toEqual([]);
      await ok(w, "post", "/api/factory/agents/pinned", pin("Factory pin"));
      expect(await ok(w, "get", "/api/factory/agents/pinned")).toEqual([
        expect.objectContaining({ companyId: w.companyId, accountName: "Factory pin" }),
      ]);

      await ok(w, "delete", "/api/agent-accounts/A-1");
      expect(await ok(w, "get", "/api/agent-accounts")).toEqual([]);
      expect(await ok(w, "get", "/api/factory/agents/pinned")).toHaveLength(1);
    }));

  it("list the ERP company's stock items only", () =>
    withFactoryWorld(async (w) => {
      const erpId = await openErpCompany(w);
      await stockItem(w, w.companyId, "FACTORY");
      const ours = await stockItem(w, erpId, "OURS");
      const ids = (rows: Array<{ id: number }>) => rows.map((row) => row.id);

      expect(ids(await ok(w, "get", "/api/stock-items/light"))).toEqual([ours]);
      expect(ids(await ok(w, "get", "/api/stock-items/light?profile=identity"))).toEqual([ours]);
      expect(ids((await ok(w, "get", "/api/stock-items?page=1&pageSize=50")).data)).toEqual([ours]);
      const offline = await ok(w, "get", "/api/stock-items?profile=offline-pages&pageSize=100");
      expect(JSON.stringify(offline)).toContain(`${w.tag}OURS`);
      expect(JSON.stringify(offline)).not.toContain(`${w.tag}FACTORY`);
    }));

  it("list, add and delete the ERP company's payroll deductions only", () =>
    withFactoryWorld(async (w) => {
      const erpId = await openErpCompany(w);
      const insert = rowInserter(w.one);
      const employee = (company_id: number) =>
        insert("employees", {
          company_id,
          code: `${w.tag}${company_id}`,
          first_name: "Sam",
          last_name: "Lee",
          join_date: "2026-01-01",
        });
      const theirs = await insert("factory_worker_deductions", {
        company_id: w.companyId,
        employee_id: await employee(w.companyId),
        amount: "5",
        deduction_date: "2026-01-05",
      });
      const ours = await employee(erpId);
      const body = { amount: "7", deductionDate: "2026-01-05" };
      const added = await ok(w, "post", `/api/payroll/workers/${ours}/deductions`, body);
      expect(added).toMatchObject({ companyId: erpId });

      const list = await ok(w, "get", "/api/payroll/worker-deductions");
      expect(list.map((row: { id: number }) => row.id)).toEqual([added.id]);
      const named = await w.agent.get(`/api/payroll/worker-deductions?companyId=${w.companyId}`);
      expect(named.status, named.text).toBe(403);
      const foreign = await w.agent.delete(`/api/payroll/workers/1/deductions/${theirs}`);
      expect(foreign.status, foreign.text).toBe(404);
      await ok(w, "delete", `/api/payroll/workers/${ours}/deductions/${added.id}`);
    }));

  it("edit the ERP company's vouchers and refuse the Factory company's", () =>
    withFactoryWorld(async (w) => {
      const erpId = await openErpCompany(w);
      const voucher = (company_id: number) =>
        rowInserter(w.one)("vouchers", {
          company_id,
          voucher_type: "Journal",
          voucher_number: `${w.tag}-${company_id}`,
          voucher_date: "2026-01-05",
          description: "Before",
          total_amount: "0",
          optional: true,
        });
      const ours = await voucher(erpId);
      const theirs = await voucher(w.companyId);

      await ok(w, "patch", `/api/vouchers/${ours}`, { description: "After" });
      const refused = await w.agent.patch(`/api/vouchers/${theirs}`).send({ description: "After" });
      expect([403, 404]).toContain(refused.status);
      const rows = await w.q<{ id: number; description: string }>(
        `SELECT id, description FROM vouchers WHERE id = ANY($1) ORDER BY id`,
        [[ours, theirs]]
      );
      expect(rows.map((row) => row.description)).toEqual(["After", "Before"]);
    }));
});
