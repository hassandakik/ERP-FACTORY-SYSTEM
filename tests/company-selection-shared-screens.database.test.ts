/**
 * Screens outside /api/factory that read Factory records (bale look-up, the orphaned bale
 * repair, wallet payments, the net profit drill-downs) follow the company that is open.
 * With an ERP company open they must not reach the Factory company remembered from
 * another tab; with the Factory company open they work as before.
 */
import { describe, expect, it } from "vitest";

import { createDraft, draftBody, fxDraftWorld, ledgerState } from "./helpers/fxWalletDraftWorld";
import { rowInserter } from "./helpers/insertRow";
import { openCompany, openErpCompany } from "./helpers/openErpCompany";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ok } from "./helpers/routeReplies";

async function productWithBale(w: FactoryWorld, company_id: number, code: string, status: string) {
  const insert = rowInserter(w.one);
  const product_id = await insert("factory_bale_products", { company_id, code, article_code: code, name: code });
  const bale = await insert("factory_bales", {
    company_id,
    product_id,
    bale_code: code,
    reference_number: code,
    weight_kg: 25,
    status,
  });
  await insert("bale_label_prints", {
    company_id,
    production_bale_id: bale,
    reference_number: code,
    article_code: code,
    approx_weight_kg: 25,
  });
  return bale;
}

const statusOf = async (w: FactoryWorld, id: number) =>
  (await w.q<{ status: string }>(`SELECT status FROM factory_bales WHERE id = $1`, [id]))[0].status;

describe("Factory records on ERP addresses", () => {
  it("look up, scan and delete only bales of the open company", () =>
    withFactoryWorld(async (w) => {
      const erpId = await openErpCompany(w);
      await productWithBale(w, w.companyId, "FAC1", "IN_STOCK");
      await productWithBale(w, erpId, "ERP1", "IN_STOCK");

      expect((await w.agent.get("/api/lookup/reference/FAC1")).status).toBe(404);
      expect((await w.agent.post("/api/lookup/reference/FAC1/scan").send({})).status).toBe(404);
      expect((await w.agent.delete("/api/lookup/reference/FAC1/delete-everywhere").send({})).status).toBe(404);
      const unseen = await w.agent.patch("/api/lookup/reference/FAC1/change-product").send({ newProductId: 1 });
      expect(unseen.status).toBe(404);
      expect((await ok(w, "get", "/api/lookup/article/FAC1")).labelPrints).toEqual([]);
      await ok(w, "get", "/api/lookup/reference/ERP1");

      await openCompany(w, w.companyId);
      await ok(w, "get", "/api/lookup/reference/FAC1");
      await ok(w, "post", "/api/lookup/reference/FAC1/scan", {});
      expect((await ok(w, "get", "/api/lookup/article/FAC1")).labelPrints).toHaveLength(1);
      expect((await w.agent.get("/api/lookup/reference/ERP1")).status).toBe(404);
    }));

  it("repair orphaned bales of the open company only", () =>
    withFactoryWorld(async (w) => {
      const erpId = await openErpCompany(w);
      await w.q(
        `INSERT INTO user_security_permissions (user_id, company_id, permission, granted_by)
         SELECT user_id, $2, permission, granted_by FROM user_security_permissions WHERE user_id = $1 AND company_id = $3`,
        [w.userId, erpId, w.companyId]
      );
      const factoryBale = await productWithBale(w, w.companyId, "FAC1", "RESERVED_FOR_ORDER");
      const erpBale = await productWithBale(w, erpId, "ERP1", "RESERVED_FOR_ORDER");

      expect(await ok(w, "post", "/api/admin/fix-orphaned-bales", {})).toMatchObject({ fixed: 1 });
      expect([await statusOf(w, erpBale), await statusOf(w, factoryBale)]).toEqual(["IN_STOCK", "RESERVED_FOR_ORDER"]);

      await openCompany(w, w.companyId);
      expect(await ok(w, "post", "/api/admin/fix-orphaned-bales", {})).toMatchObject({ fixed: 1 });
      expect(await statusOf(w, factoryBale)).toBe("IN_STOCK");
    }));

  it("leave the Factory company's wallet and its drafts alone while the ERP company is open", () =>
    withFactoryWorld(async (w) => {
      const world = await fxDraftWorld(w);
      const draftId = await createDraft(w, world);
      const before = await ledgerState(w);
      const erpId = await openErpCompany(w);

      const paid = await w.agent.post("/api/vouchers/payment-receipt").send(draftBody(world));
      expect(paid.status, paid.text).toBeGreaterThanOrEqual(400);
      const settled = await w.agent.patch(`/api/vouchers/${draftId}/optional`).send({ optional: false });
      expect(settled.status, settled.text).toBeGreaterThanOrEqual(400);
      expect(await ledgerState(w)).toEqual(before);
      expect(await w.q(`SELECT id FROM vouchers WHERE company_id = $1`, [erpId])).toEqual([]);
    }));

  it("total direct expenses per company: ERP reports the open one, Factory analytics the Factory one", () =>
    withFactoryWorld(async (w) => {
      const erpId = await openErpCompany(w);
      const insert = rowInserter(w.one);
      const expense = async (company_id: number, amount: string) => {
        const ledger_account_id = await insert("ledger_accounts", {
          company_id,
          code: `${w.tag}X`,
          name: "Fuel",
          account_type: "Direct Expense",
        });
        const voucher_id = await insert("vouchers", {
          company_id,
          voucher_type: "Journal",
          voucher_number: `${w.tag}-${company_id}`,
          voucher_date: "2026-01-05",
          total_amount: amount,
        });
        await insert("voucher_entries", {
          company_id,
          voucher_id,
          ledger_account_id,
          debit_amount: amount,
          credit_amount: "0",
        });
      };
      await expense(erpId, "30");
      await expense(w.companyId, "80");

      expect((await ok(w, "get", "/api/reports/net-profit-statement/direct-expenses")).total).toBe(30);
      expect((await ok(w, "get", "/api/factory/analytics/direct-expenses")).total).toBe(80);
    }));
});
