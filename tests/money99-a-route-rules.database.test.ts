/** Smaller money routes: waste bales back to stock, retail ledger access, local supplier payments, transfer previews. */
import { describe, expect, it } from "vitest";

import { registerVoucherDeleteRoutes } from "../server/routes/voucher-entries/delete";
import { rowInserter } from "./helpers/insertRow";
import { routeAlone, whileFailing } from "./helpers/money99aRoute";
import { ledgerOf, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

it("deleting a waste dispatch puts its bales back in stock and removes it from the daybook", async () => {
  await withFactoryWorld(async (w) => {
    const insert = rowInserter(w.one);
    const dispatch = await insert("factory_bale_waste_dispatches", {
      company_id: w.companyId,
      dispatch_date: "2026-06-15",
      dispatch_number: `${w.tag}W1`,
      total_bales: 1,
    });
    const item = await insert("stock_items", { company_id: w.companyId, code: "WIPE", name: "Wiper", uom: "PCS" });
    const bale = (reference: string, over: Row) =>
      insert("factory_bales", {
        company_id: w.companyId,
        reference_number: `${w.tag}${reference}`,
        article_code: "WIPE",
        erp_location_id: w.locationId,
        weight_kg: "20",
        total_cost: "8",
        ...over,
      });
    const gone = await bale("A", { status: "WASTE_DISPATCHED", waste_dispatch_id: dispatch });
    const other = await bale("B", { status: "SOLD" });
    await insert("factory_daybook_entries", {
      company_id: w.companyId,
      description: "Waste",
      tx_date: "2026-06-15",
      tx_type: "WASTE",
      reference_table: "factory_bale_waste_dispatches",
      reference_id: dispatch,
    });
    const remove = () => w.agent.delete(`/api/factory/waste-dispatch/${dispatch}`);
    const res = await remove();
    expect([res.status, res.body.restoredBales]).toEqual([200, 1]);
    expect(
      await w.q("SELECT id, status, waste_dispatch_id FROM factory_bales WHERE company_id = $1 ORDER BY id", [
        w.companyId,
      ])
    ).toEqual([
      { id: gone, status: "IN_STOCK", waste_dispatch_id: null },
      { id: other, status: "SOLD", waste_dispatch_id: null },
    ]);
    expect(await w.q("SELECT quantity::float8 AS quantity FROM inventory WHERE stock_item_id = $1", [item])).toEqual([
      { quantity: 1 },
    ]);
    expect(await w.q("SELECT id FROM factory_daybook_entries WHERE reference_id = $1", [dispatch])).toEqual([]);
    expect((await remove()).status).toBe(404);
  });
});

it("the voucher delete route gives a month's rent back as unpaid", async () => {
  await withFactoryWorld(
    async (w) => {
      const insert = rowInserter(w.one);
      const cash = await ledgerOf(w, "TILL", "Cash");
      const rent = await ledgerOf(w, "RENTAL", "Income");
      const voucherId = await voucherOf(w, [
        [cash, "60", "0"],
        [rent, "0", "60"],
      ]);
      const unit = await insert("property_units", {
        company_id: w.companyId,
        location_group: "A",
        unit_number: "1",
        unit_type: "SHOP",
      });
      const contract = await insert("property_contracts", {
        company_id: w.companyId,
        unit_id: unit,
        tenant_name: "Tenant",
        start_date: "2026-01-01",
      });
      const month = { company_id: w.companyId, contract_id: contract, unit_id: unit };
      const row = await insert("property_monthly_ledger", { ...month, year: 2026, month: 6, paid_amount: "90" });
      await insert("property_payments", {
        ...month,
        for_year: 2026,
        for_month: 6,
        payment_date: "2026-06-15",
        amount: "60",
        voucher_id: voucherId,
        ledger_row_id: row,
      });
      const res = await routeAlone(w, registerVoucherDeleteRoutes).delete(`/api/vouchers/${voucherId}`);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(await w.q("SELECT paid_amount::float8 AS paid FROM property_monthly_ledger WHERE id = $1", [row])).toEqual(
        [{ paid: 30 }]
      );
      expect(await w.q("SELECT id FROM property_payments WHERE voucher_id = $1", [voucherId])).toEqual([]);
    },
    { companyType: "properties" }
  );
});

describe("the retail inventory ledger", () => {
  const base = "/api/retail/financial";

  it("is not for a person tied to one shop, and its opening needs a real date, a reviewed plan and consent", async () => {
    await withFactoryWorld(
      async (w) => {
        const owner = await w.agentFor("Owner");
        const pos = await w.agentFor("POS");
        expect((await pos.get(`${base}/inventory-opening/preview?openingDate=2026-06-01`)).status).toBe(403);
        expect((await owner.get(`${base}/inventory-opening/preview?openingDate=June`)).body.message).toBe(
          "Invalid date"
        );
        const apply = (body: object) => owner.post(`${base}/inventory-opening/apply`).send(body);
        expect((await apply({ openingDate: "2026-06-01" })).body.message).toBe("Confirmation is required");
        expect((await apply({ confirm: true, openingDate: "1 June" })).body.message).toBe("Invalid date");
        expect((await apply({ confirm: true, openingDate: "2026-06-01", planHash: "x" })).body.message).toBe(
          "The reviewed plan hash is required"
        );
        const viewer = await w.agentFor("View Only");
        await w.q(
          "UPDATE user_company_roles SET assigned_location_id = $2 WHERE company_id = $1 AND role = 'View Only'",
          [w.companyId, w.locationId]
        );
        const tied = await viewer.get(`${base}/inventory-reconciliation`);
        expect([tied.status, tied.body.message]).toEqual([
          403,
          "The inventory ledger requires company-wide Retail access.",
        ]);
        expect(await w.q("SELECT id FROM vouchers WHERE company_id = $1", [w.companyId])).toEqual([]);
      },
      { companyType: "retail" }
    );
  });

  it("reports a cash reason list that cannot be read instead of an empty one", async () => {
    await withFactoryWorld(
      async (w) => {
        expect((await w.agent.get(`${base}/cash-reasons`)).status).toBe(200);
        const failed = await whileFailing(w, /retail_cash_reason/, () => w.agent.get(`${base}/cash-reasons`));
        expect(failed.status).toBe(500);
        expect(failed.body.reasons).toBeUndefined();
      },
      { companyType: "retail" }
    );
  });
});

describe("a payment to the company's own supplier", () => {
  async function supplierPayment(w: FactoryWorld) {
    const supplier = await rowInserter(w.one)("suppliers", {
      company_id: w.companyId,
      code: `${w.tag}S`,
      legal_name: "Supplier",
      email: `${w.tag}@x.test`,
    });
    const cash = await ledgerOf(w, "TILL", "Cash");
    let request = 0;
    const pay = (over: object) =>
      w.agent.post("/api/vouchers/payment-receipt").send({
        voucherType: "Payment",
        voucherDate: "2026-06-15",
        paymentAccountType: "ledger",
        paymentAccountId: cash,
        entries: [{ accountType: "supplier", accountId: supplier, amount: "10.00" }],
        localSupplierVoucher: true,
        clientRequestId: `${w.tag}-pay${++request}`,
        ...over,
      });
    return { supplier, pay };
  }

  it("never uses a supplier or bank account of another company", async () => {
    await withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const { supplier, pay } = await supplierPayment(w);
        const other = await insert("companies", { code: `${w.tag}O`, name: `${w.tag} other`, company_type: "erp" });
        const foreignBank = await insert("bank_accounts", {
          company_id: other,
          code: "B1",
          name: "Bank",
          bank_name: "Bank",
          account_number: "1",
        });
        const answers = [
          await pay({ localSupplierVoucher: "yes" }),
          await pay({ entries: [{ accountType: "supplier", accountId: supplier + 1000000, amount: "10.00" }] }),
          await pay({ paymentAccountType: "bank", paymentAccountId: foreignBank }),
        ];
        expect(answers.map((res) => res.body.code)).toEqual([
          "IC_LOCAL_SUPPLIER_INPUT",
          "IC_LOCAL_SUPPLIER_SCOPE",
          "IC_LOCAL_SUPPLIER_SCOPE",
        ]);
        expect(await w.q("SELECT id FROM vouchers WHERE company_id = $1", [w.companyId])).toEqual([]);
        expect((await pay({})).status).toBeLessThan(300);
      },
      { companyType: "erp" }
    );
  });

  it("is an ERP company's payment only", async () => {
    await withFactoryWorld(
      async (w) => {
        const { pay } = await supplierPayment(w);
        expect((await pay({})).body.code).toBe("IC_LOCAL_SUPPLIER_COMPANY");
      },
      { companyType: "properties" }
    );
  });
});

it("a transfer preview or feedback that cannot be stored is reported, not half done", async () => {
  await withFactoryWorld(
    async (w) => {
      const insert = rowInserter(w.one);
      const shop = await insert("locations", { company_id: w.companyId, code: `${w.tag}S`, name: "Shop" });
      const item = await insert("stock_items", {
        company_id: w.companyId,
        code: `${w.tag}I`,
        name: "Bale",
        uom: "PCS",
      });
      const failing = (path: string, body: object, statement = /insert into "ai_action_log"/) =>
        whileFailing(w, statement, () => w.agent.post(`/api/stock-transfers/${path}`).send(body));
      const preview = await failing(
        "smart-preview",
        {
          sourceLocationIds: [w.locationId],
          destinationLocationId: shop,
          targetQuantity: 1,
        },
        /inventory/i
      );
      const imported = await failing("smart-feedback/import", {
        destinationLocationId: shop,
        sourceLocationIds: [w.locationId],
        items: [{ stockItemId: item, sourceLocationId: w.locationId, quantity: 1 }],
      });
      const reset = await failing("smart-feedback/reset", {});
      expect([preview, imported, reset].map((res) => [res.status, res.body.message])).toEqual([
        [500, "Failed to generate smart transfer preview"],
        [500, "Failed to record smart transfer feedback"],
        [500, "Failed to reset smart transfer feedback baseline"],
      ]);
    },
    { companyType: "erp" }
  );
});
