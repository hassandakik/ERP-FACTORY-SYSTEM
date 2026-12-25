/** Imported purchases, corrections after the books were closed, and side work that fails without undoing a voucher. */
import { describe, expect, it, vi } from "vitest";

import { db } from "../server/db";
import { readVoucherEditVersion } from "../server/services/accounting/voucher/voucherEditVersion";
import { registerVoucherDeleteRoutes } from "../server/routes/voucher-entries/delete";
import { registerVoucherPaymentRoutes } from "../server/routes/vouchers/voucherPaymentRoutes";
import { closeBooks } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { routeAlone, whileFailing } from "./helpers/money99aRoute";
import { ledgerOf, linesOf, postedAs, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });

describe("importing a purchase", () => {
  async function importing(w: FactoryWorld) {
    const insert = rowInserter(w.one);
    const supplier = await insert("suppliers", {
      company_id: w.companyId,
      code: `${w.tag}S`,
      legal_name: "Supplier",
      email: `${w.tag}@x.test`,
    });
    const item = await insert("stock_items", { company_id: w.companyId, code: `${w.tag}I`, name: "Bale", uom: "PCS" });
    const container = `${w.tag}CN`;
    const send = (over: object = {}, freight = 0) =>
      w.agent.post("/api/po-import/import").send({
        fileHash: `${w.tag}-hash`,
        fileName: "purchase.xlsx",
        containerNumber: container,
        supplierId: supplier,
        importDate: "2026-06-15",
        freightPaidBy: "supplier",
        preview: [
          {
            containerNumber: container,
            itemsTotal: 100,
            chargesTotal: freight,
            grandTotal: 100 + freight,
            itemsCount: 1,
            charges: { freight, surcharge: 0, fumigation: 0, documentCharges: 0, discount: 0, otherCharges: 0 },
            items: [
              {
                poNumber: `${w.tag}PO`,
                stockItemId: item,
                barcode: `${w.tag}I`,
                itemName: "Bale",
                quantity: 10,
                rate: 10,
                lineTotal: 100,
                currency: "USD",
              },
            ],
          },
        ],
        ...over,
      });
    const posted = () =>
      w.q(
        `SELECT la.code, ve.supplier_id AS supplier, ve.debit_amount::float8 AS debit, ve.credit_amount::float8 AS credit
           FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
           LEFT JOIN ledger_accounts la ON la.id = ve.ledger_account_id
          WHERE v.company_id = $1 ORDER BY ve.id`,
        [w.companyId]
      );
    return { supplier, send, posted };
  }

  it("owes the goods to the supplier and freight the company pays itself to the freight account", async () => {
    await erp(async (w) => {
      const { supplier, send, posted } = await importing(w);
      const carrier = await ledgerOf(w, "CARRIER", "Liability");
      const res = await send({ freightPaidBy: "parent", freightParentAccountId: carrier }, 15);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(await posted()).toEqual([
        { code: "PURCHASES", supplier: null, debit: 100, credit: 0 },
        { code: null, supplier, debit: 0, credit: 100 },
        { code: "PURCHASES", supplier: null, debit: 15, credit: 0 },
        { code: "CARRIER", supplier: null, debit: 0, credit: 15 },
      ]);
    });
  });

  it("needs the partner's goods-in-transit accounts", async () => {
    await withFactoryWorld(
      async (w) => {
        const { send, posted } = await importing(w);
        const res = await send();
        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/SP accounts not configured/);
        expect(await posted()).toEqual([]);
      },
      { companyType: "supplier_partner" }
    );
  });
});

describe("after the books were closed", () => {
  it("an edited payment stays as it was and is replaced by one in the open period", async () => {
    await erp(async (w) => {
      const cash = await ledgerOf(w, "TILL", "Cash");
      const cost = await ledgerOf(w, "COST", "Expense");
      const id = await voucherOf(
        w,
        [
          [cost, "50", "0"],
          [cash, "0", "50"],
        ],
        { voucher_type: "Payment", voucher_date: "2026-01-15" }
      );
      await postedAs(w, id, "payment-receipt");
      await closeBooks(w, "2026-01-31");
      const edit = (version?: string | null) =>
        routeAlone(w, registerVoucherPaymentRoutes)
          .patch(`/api/vouchers/${id}/payment-receipt`)
          .send({
            voucherType: "Payment",
            voucherDate: "2026-01-15",
            paymentAccountType: "ledger",
            paymentAccountId: cash,
            entries: [{ accountType: "ledger", accountId: cost, amount: "70.00" }],
            ...(version ? { expectedVersion: version } : {}),
          });
      const blind = await edit();
      expect([blind.status, blind.body.code]).toEqual([409, "VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD"]);
      const res = await edit(await readVoucherEditVersion(db, id, w.companyId));
      expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
      expect(await linesOf(w, id)).toEqual([
        [cost, "50.00", "0.00"],
        [cash, "0.00", "50.00"],
      ]);
      expect(
        await w.q(
          `SELECT ve.ledger_account_id AS account, SUM(ve.debit_amount - ve.credit_amount)::float8 AS net
             FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
            WHERE v.company_id = $1 GROUP BY 1 ORDER BY 2 DESC`,
          [w.companyId]
        )
      ).toEqual([
        { account: cost, net: 70 },
        { account: cash, net: -70 },
      ]);
      const open = "SELECT count(*)::int AS n FROM vouchers WHERE company_id = $1 AND voucher_date > '2026-01-31'";
      expect(await w.q(open, [w.companyId])).toEqual([{ n: 2 }]);
    });
  });

  it("a deleted sale is cancelled in the open period and keeps its own voucher and lines", async () => {
    await erp(async (w) => {
      const insert = rowInserter(w.one);
      const cash = await ledgerOf(w, "CASH", "Cash");
      const sales = await ledgerOf(w, "SALES", "Income");
      const item = await insert("stock_items", {
        company_id: w.companyId,
        code: `${w.tag}I`,
        name: "Bale",
        uom: "PCS",
      });
      const sale = { voucher_type: "Sales", voucher_date: "2026-01-15", location_id: w.locationId };
      const id = await voucherOf(
        w,
        [
          [cash, "1000", "0"],
          [sales, "0", "1000"],
        ],
        sale
      );
      await insert("sales_items", {
        voucher_id: id,
        stock_item_id: item,
        quantity: "10",
        selling_price: "100",
        cost_price: "70",
        total_sales: "1000",
        total_cost: "700",
        profit: "300",
        value_moved: "700",
      });
      await insert("inventory", {
        company_id: w.companyId,
        location_id: w.locationId,
        stock_item_id: item,
        quantity: "20",
        average_rate: "70",
        total_value: "1400",
      });
      await closeBooks(w, "2026-01-31");
      const remove = () => routeAlone(w, registerVoucherDeleteRoutes).delete(`/api/vouchers/${id}`);
      vi.stubEnv("OFFLINE_PC_LOCAL_MODE", "entry");
      const offline = await remove();
      vi.unstubAllEnvs();
      expect([offline.status, offline.body.code]).toEqual([409, "CLOSED_POS_CORRECTION_ONLINE_REQUIRED"]);
      const res = await remove();
      expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
      expect(await w.q("SELECT deleted_at FROM vouchers WHERE id = $1", [id])).toEqual([{ deleted_at: null }]);
      const net = await w.q(
        `SELECT SUM(ve.debit_amount - ve.credit_amount)::float8 AS net
           FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
          WHERE v.company_id = $1 AND ve.ledger_account_id = ANY($2) GROUP BY ve.ledger_account_id`,
        [w.companyId, [cash, sales]]
      );
      expect(net).toEqual([{ net: 0 }, { net: 0 }]);
      expect(await w.q("SELECT quantity::float8 AS quantity FROM inventory WHERE stock_item_id = $1", [item])).toEqual([
        { quantity: 30 },
      ]);
    });
  });
});

describe("side work that fails after a voucher was saved", () => {
  it("never undoes the new journal", async () => {
    await withFactoryWorld(async (w) => {
      const cash = await ledgerOf(w, "TILL", "Cash");
      const customer = await rowInserter(w.one)("customers", {
        company_id: w.companyId,
        code: `${w.tag}C`,
        legal_name: "Buyer",
      });
      const failing = <T>(work: () => PromiseLike<T>) =>
        whileFailing(w, /customer_order_charges|"factory_settings"/i, work);
      const created = await failing(() =>
        w.agent.post("/api/vouchers/journal").send({
          voucherDate: "2026-06-15",
          clientRequestId: `${w.tag}-side`,
          entries: [
            { accountType: "customer", accountId: customer, type: "DR", amount: "60.00" },
            { accountType: "ledger", accountId: cash, type: "CR", amount: "60.00" },
          ],
        })
      );
      expect(created.status, JSON.stringify(created.body)).toBeLessThan(300);
      const voucher: Row = created.body.voucher ?? created.body;
      expect((await linesOf(w, Number(voucher.id))).map((line) => line[1])).toContain("60.00");
    });
  });
});
