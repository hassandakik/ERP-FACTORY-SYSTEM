/** Correcting a closed POS sale onto another cash, bank or customer account posts only the difference today. */
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { postClosedPosPriceCorrectionTx } from "../server/services/pos/edit/postClosedPosPriceCorrection";
import { closeBooks, ledger } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function closedSale(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const cash = await ledger(w, "CASH", "Cash");
  const revenue = await ledger(w, "SALES", "Income");
  const item = await insert("stock_items", { company_id: w.companyId, code: `${w.tag}SKU`, name: "Shirt", uom: "PCS" });
  const voucherId = await insert("vouchers", {
    company_id: w.companyId,
    voucher_number: `${w.tag}SALE`,
    voucher_type: "Sales",
    voucher_date: "2026-01-15",
    total_amount: "1000",
    location_id: w.locationId,
    currency: "USD",
    optional: false,
  });
  await w.q(
    "INSERT INTO voucher_entries(company_id,voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES($1,$2,$3,1000,0),($1,$2,$4,0,1000)",
    [w.companyId, voucherId, cash, revenue]
  );
  const line = await insert("sales_items", {
    voucher_id: voucherId,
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
  const correct = (payment: { type?: unknown; id?: unknown; credit?: unknown }, revision = 0) =>
    db.transaction((tx) =>
      postClosedPosPriceCorrectionTx(tx, {
        voucherId,
        currentCompanyId: w.companyId,
        userId: w.userId,
        username: w.username,
        userRole: "Admin",
        canSellNegativeStock: false,
        body: {
          closedPeriodCorrectionRevision: revision,
          description: "",
          items: [{ id: line, stockItemId: item, quantity: "10", sellingPrice: "100" }],
          paymentAccountType: payment.type,
          paymentAccountId: payment.id,
          isCreditSale: payment.credit,
          voucherDate: "2026-01-15",
          locationId: w.locationId,
        },
      })
    );
  const posted = () =>
    w.q(
      `SELECT ve.ledger_account_id AS ledger, ve.bank_account_id AS bank, ve.customer_id AS customer,
              sum(ve.debit_amount-ve.credit_amount)::float8 AS net
         FROM voucher_entries ve JOIN vouchers v ON v.id=ve.voucher_id
        WHERE v.company_id=$1 AND v.source_module='ERP_POS_CORRECTION'
        GROUP BY 1,2,3 HAVING sum(ve.debit_amount-ve.credit_amount) <> 0 ORDER BY net`,
      [w.companyId]
    );
  return { insert, cash, revenue, correct, posted };
}

const inErp = (work: (w: FactoryWorld) => Promise<void>) => withFactoryWorld(work, { companyType: "erp" });

describe("payment account of a closed POS correction", () => {
  it("moves the whole receipt from cash to the bank account", async () => {
    await inErp(async (w) => {
      const s = await closedSale(w);
      const bank = await s.insert("bank_accounts", {
        company_id: w.companyId,
        account_number: "1",
        bank_name: "B",
        code: `${w.tag}B`,
        name: "Bank",
      });
      const result = await s.correct({ type: "bank", id: bank, credit: false });
      expect(result.body.correctionAmount).toBe("0.00");
      expect(await s.posted()).toEqual([
        { ledger: s.cash, bank: null, customer: null, net: -1000 },
        { ledger: null, bank, customer: null, net: 1000 },
      ]);
    });
  });

  it("turns the sale into a customer debt", async () => {
    await inErp(async (w) => {
      const s = await closedSale(w);
      const receivable = await ledger(w, "RECV", "Asset");
      const customer = await s.insert("customers", {
        company_id: w.companyId,
        code: `${w.tag}C`,
        legal_name: "Buyer",
        ledger_account_id: receivable,
      });
      await s.correct({ type: "credit", id: receivable, credit: true });
      expect(await s.posted()).toEqual([
        { ledger: s.cash, bank: null, customer: null, net: -1000 },
        { ledger: receivable, bank: null, customer, net: 1000 },
      ]);
    });
  });

  it("refuses accounts that cannot take the payment and posts nothing", async () => {
    await inErp(async (w) => {
      const s = await closedSale(w);
      const euro = await s.insert("bank_accounts", {
        company_id: w.companyId,
        account_number: "2",
        bank_name: "B",
        code: `${w.tag}E`,
        name: "Euro",
        currency: "EUR",
      });
      const refusals: Array<[Parameters<typeof s.correct>[0], string]> = [
        [{ type: "card", id: s.cash }, "Invalid payment account"],
        [{ type: "cash", id: "x" }, "Invalid payment account"],
        [{ type: "cash", id: s.cash, credit: true }, "Credit sale and payment account disagree"],
        [{ type: "bank", id: euro }, "Select an active USD bank account"],
        [{ type: "credit", id: s.cash }, "Select a linked customer receivable account"],
        [{ type: "ledger", id: s.revenue }, "Select a cash account"],
        [{ type: "ledger", id: 999999999 }, "Payment account not found"],
        [{ credit: true }, "Select the new payment or customer account"],
      ];
      for (const [payment, message] of refusals) await expect(s.correct(payment)).rejects.toThrow(message);
      expect((await s.correct({})).body.correctionAmount).toBe("0.00");
      expect(await s.posted()).toEqual([]);
    });
  });
});
