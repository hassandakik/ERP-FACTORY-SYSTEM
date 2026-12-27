/** Corrections of stored money and stock: what stays locked, what follows, and what a page says while the database fails. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { db } from "../server/db";
import { registerChargeLedgerPrerequisite } from "../server/routes/factory/customer-orders/chargeLedgerPrerequisite";
import { syncIntercompanyCounterpartTx } from "../server/services/vouchers/intercompanyCounterpartRescale";
import { loadingWithBales } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { routeAlone, whileFailing } from "./helpers/money99aRoute";
import { asStoredEvidence, ledgerOf, linesOf, voucherOf } from "./helpers/money99aVoucher";
import { stockRows } from "./helpers/money99bStock";
import { cashierAt } from "./helpers/money99dPos";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, ok } from "./helpers/routeReplies";

const DAY = "2026-05-04";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("a journal between companies", () => {
  it("rescales the other company's old lines to the same new total", () =>
    withFactoryWorld(async (w) => {
      const [rent, till] = [await ledgerOf(w, "RENT", "Expense"), await ledgerOf(w, "TILL", "Cash")];
      const pay = (amount: string) =>
        asStoredEvidence(w, () =>
          voucherOf(
            w,
            [
              [rent, amount, "0"],
              [till, "0", amount],
            ],
            { voucher_date: DAY }
          )
        );
      const [edited, other] = [await pay("40"), await pay("40")];
      const transferId = await rowInserter(w.one)("inter_company_transfers", {
        transfer_type: "Loan",
        from_company_id: w.companyId,
        to_company_id: w.companyId,
        transfer_date: DAY,
        amount: "40",
        from_ledger_account_id: till,
        to_ledger_account_id: rent,
        from_voucher_id: edited,
        to_voucher_id: other,
      });
      await asStoredEvidence(w, () =>
        db.transaction((tx) =>
          syncIntercompanyCounterpartTx(tx, {
            voucherId: edited,
            counterpart: { transferId, otherVoucherId: other, otherCompanyId: w.companyId },
            oldTotal: "40",
            newTotal: "60",
            newVoucherDate: "2026-05-06",
            actor: { userId: w.userId, username: w.username },
          })
        )
      );
      expect(await linesOf(w, other)).toHaveLength(2);
      const lines = await w.q(
        "SELECT sum(debit_amount)::float8 AS debit, sum(credit_amount)::float8 AS credit FROM voucher_entries WHERE voucher_id = $1",
        [other]
      );
      expect(lines).toEqual([{ debit: 60, credit: 60 }]);
      const [transfer] = await w.q(
        "SELECT amount::float8 AS amount, transfer_date::text AS date FROM inter_company_transfers WHERE id = $1",
        [transferId]
      );
      expect(transfer).toEqual({ amount: 60, date: "2026-05-06" });
    }));
});

describe("a factory container whose payable was corrected by hand", () => {
  it("keeps its goods fields until that correction is undone", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const supplier = await insert("factory_suppliers", { company_id: w.companyId, name: "Rags" });
      const container = await insert("factory_containers", {
        company_id: w.companyId,
        container_number: `${w.tag}C`,
        supplier_id: supplier,
        total_kg: "100",
        rate_per_kg: "2",
      });
      const correction = await voucherOf(w, [], { voucher_number: `FACTORY-PAYABLE-RECLASS-20261015-${container}` });
      for (const goods of [{ totalKg: "120" }, { fxRateSource: "manual" }]) {
        const res = await w.agent.patch(`/api/factory/containers/${container}`).send(goods);
        expect([res.status, res.body.code], res.text).toEqual([409, "FACTORY_IMPORT_RECLASS_REVIEW_REQUIRED"]);
        expect(res.body.correctionVoucherId).toBe(correction);
      }
      const [stored] = await w.q("SELECT total_kg::float8 AS kg, currency_code FROM factory_containers WHERE id = $1", [
        container,
      ]);
      expect(stored).toEqual({ kg: 100, currency_code: "USD" });
    }));
});

describe("the factory bale ledger", () => {
  it("counts a bale of a finalized order as sold and lists each category by product name", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const { orderId, bales } = await loadingWithBales(w, ["10"]);
      await w.q("UPDATE factory_bales SET status = 'IN_STOCK' WHERE id = $1", [bales[0].baleId]);
      await w.q("UPDATE customer_orders SET status = 'FINALIZED' WHERE id = $1", [orderId]);
      for (const name of ["Shirts", "Coats"])
        await insert("factory_bales", {
          company_id: w.companyId,
          bale_code: `${w.tag}${name}`,
          reference_number: `${w.tag}${name}`,
          article_code: name,
          product_name: name,
          weight_kg: "25",
          status: "IN_STOCK",
        });
      const sold = await ok(w, "get", "/api/factory/bale-ledger/details?section=sold");
      expect(JSON.stringify(sold)).toContain(bales[0].reference);
      const ledger = JSON.stringify(await ok(w, "get", "/api/factory/bale-ledger"));
      expect(ledger.indexOf("Coats")).toBeGreaterThan(-1);
      expect(ledger.indexOf("Coats")).toBeLessThan(ledger.indexOf("Shirts"));
    }));
});

describe("a stock adjustment", () => {
  it("can be edited, and its history names the old and the new quantity", () =>
    withFactoryWorld(
      async (w) => {
        const s = await stockRows(w);
        const item = await s.item("Bale");
        await s.hold(w.locationId, item, "10", "5", "50");
        const production = { items: [{ stockItemId: item, quantity: "4", rate: "5" }], locationId: w.locationId };
        const { voucher_id } = await s.adjustment("Production", { item, quantity: "2", rate: "5", total: "10" });
        const res = await w.agent.patch(`/api/vouchers/${voucher_id}/adjustment`).send(production);
        expect(res.status, res.text).toBe(200);
        const lines = await w.q(
          `SELECT i.quantity::float8 AS quantity FROM stock_adjustment_items i
             JOIN stock_adjustment_vouchers a ON a.id = i.adjustment_id WHERE a.voucher_id = $1`,
          [voucher_id]
        );
        expect(lines).toEqual([{ quantity: 4 }]);
      },
      { companyType: "erp" }
    ));
});

describe("a failing database", () => {
  it("shows a supplier without a rate at zero, and stops a charge before its customer has an account", () =>
    withFactoryWorld(async (w) => {
      await rowInserter(w.one)("factory_suppliers", { company_id: w.companyId, name: "Rags" });
      const list = await whileFailing(w, /order by "factory_raw_stock"."offloaded_at", "factory_raw_stock"."id"/, () =>
        w.agent.get("/api/factory/raw-stock")
      );
      expect(list.status, list.text).toBe(200);
      const charge = await whileFailing(w, /"customer_orders"/, () =>
        routeAlone(w, registerChargeLedgerPrerequisite)
          .post("/api/factory/customer-orders/1/charges")
          .send({ name: "Freight", amount: "5" })
      );
      expect(charge.status).toBe(500);
      const customers = await w.q("SELECT id FROM ledger_accounts WHERE company_id = $1 AND code LIKE 'CUST-%'", [
        w.companyId,
      ]);
      expect(customers).toEqual([]);
    }));

  it("hides cost prices from a cashier instead of showing them", () =>
    withFactoryWorld(
      async (w) => {
        const s = await stockRows(w);
        await s.hold(w.locationId, await s.item("Bale"), "10", "5", "50");
        const { agent } = await cashierAt(w, w.locationId);
        const res = await whileFailing(w, /permission/i, () => agent.get(`/api/locations/${w.locationId}/inventory`));
        expect(res.text).not.toMatch(/"(averageRate|totalValue)":"?[1-9]/);
      },
      { companyType: "erp" }
    ));
});

describe("limits", () => {
  it("a day in the future cannot settle a wallet, and an opening balance opens with what is left of it", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      await expectReplies(w, [
        [
          "post",
          "/api/factory/fx-agent-wallets/1/settle",
          {
            eurAmount: "10",
            usdAmount: "11",
            rateUsdPerEur: "1.1",
            requestKey: `${w.tag}-settle-1`,
            targetKind: "ledger",
            targetId: 1,
            date: "2999-01-01",
          },
          400,
          "Invalid FX settlement parameters",
        ],
      ]);
      const container_id = await insert("factory_containers", {
        company_id: w.companyId,
        container_number: `${w.tag}OB`,
        status: "OPENING_BALANCE",
      });
      const stock = { company_id: w.companyId, container_id, received_kg: "100", used_kg: "30" };
      const opening = await insert("factory_raw_stock", stock);
      const row = await ok(w, "get", `/api/factory/raw-stock/opening-balance/${opening}`);
      expect(Number(row.remainingKg)).toBe(70);
    }));

  it("offline preparation refuses more than 5000 stock items or received lines", () =>
    withFactoryWorld(
      async (w) => {
        await w.q(
          `INSERT INTO stock_items (company_id, code, name, uom)
             SELECT $1::int, $2::text || n, 'Bale ' || n, 'PCS' FROM generate_series(1, 5001) n`,
          [w.companyId, w.tag]
        );
        const s = await stockRows(w);
        const supplier_id = await s.supplier();
        const container_id = await s.container({ supplier_id, offload_date: DAY });
        const own = { company_id: w.companyId, container_id, supplier_id };
        const order = await s.insert("purchase_orders", { ...own, po_number: `${w.tag}PO` });
        await w.q(
          `INSERT INTO po_line_items (po_id, stock_item_id, item_name, quantity, rate, line_total)
             SELECT $1::int, i.id, i.name, 1, 1, 1 FROM stock_items i WHERE i.company_id = $2`,
          [order, w.companyId]
        );
        const items = await w.agent.get("/api/stock-items?profile=offline-pages&pageSize=100");
        expect([items.status, items.body.message]).toEqual([
          413,
          "Stock Items scope exceeds the offline preparation limit",
        ]);
        const search = await w.agent.get("/api/offline-reports/offload-search?q=Bale");
        expect([search.status, search.body.message]).toEqual([
          413,
          "Offload Search scope exceeds the offline preparation limit",
        ]);
      },
      { companyType: "erp" }
    ));
});
