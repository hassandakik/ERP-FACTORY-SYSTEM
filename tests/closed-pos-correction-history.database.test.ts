import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import {
  canCorrectClosedPosPrice,
  readClosedPosPriceEditor,
  readClosedPosPriceState,
} from "../server/services/pos/edit/closedPosPriceCorrectionState";
import {
  CLOSED_POS_PRICE_MODULE,
  CLOSED_POS_PRICE_SOURCE,
  ClosedPosPriceError,
} from "../shared/closedPosPriceCorrection";
import { rowInserter } from "./helpers/insertRow";
import { withReportWorld, type ReportWorld } from "./helpers/reportCaseWorld";

/** One posted cash sale of 2 × 10 and a way to add linked correction vouchers to it. */
async function closedSale(w: ReportWorld) {
  const insert = rowInserter(w.one);
  const [cash, revenue] = [await w.ledger("Till", "Cash"), await w.ledger("Sales", "Income")];
  const stockItem = await insert("stock_items", {
    company_id: w.companyId,
    code: `${w.tag}S`,
    name: "Shirts",
    uom: "KG",
  });
  const saleLine = (voucherId: number, over: object = {}) =>
    insert("sales_items", {
      voucher_id: voucherId,
      stock_item_id: stockItem,
      quantity: 0,
      selling_price: 12,
      cost_price: 6,
      total_sales: 4,
      total_cost: 0,
      value_moved: 0,
      profit: 4,
      ...over,
    });
  const entry = (voucherId: number, over: object) =>
    insert("voucher_entries", { company_id: w.companyId, voucher_id: voucherId, ...over });
  const sale = await w.voucher("Sales", "2026-01-10", { total: 20 });
  await w.q("UPDATE vouchers SET location_id = $1 WHERE id = $2", [w.locationId, sale]);
  const debit = await entry(sale, { ledger_account_id: cash, debit_amount: 20, credit_amount: 0 });
  const credit = await entry(sale, { ledger_account_id: revenue, debit_amount: 0, credit_amount: 20 });
  const original = [
    {
      id: 1,
      stockItemId: stockItem,
      quantity: "2",
      sellingPrice: "10",
      totalSales: "20.00",
      totalCost: "12.00",
      valueMoved: "12.00",
    },
  ];

  /** A correction voucher whose revenue entry equals `net` (negative for a reversal). */
  async function correction(
    source: string,
    net: number,
    over: { voucher?: object; line?: object; account?: number } = {}
  ) {
    const id = await insert("vouchers", {
      company_id: w.companyId,
      voucher_number: `${w.tag}C${source.replace(/:/g, "-")}`,
      voucher_type: "Sales",
      voucher_date: "2026-10-01",
      total_amount: Math.abs(net),
      source_module: CLOSED_POS_PRICE_MODULE,
      location_id: w.locationId,
      ...over.voucher,
    });
    const revenueAccount = over.account ?? revenue;
    const [dr, cr] = net < 0 ? [revenueAccount, cash] : [cash, revenueAccount];
    await entry(id, { ledger_account_id: dr, debit_amount: Math.abs(net), credit_amount: 0 });
    await entry(id, { ledger_account_id: cr, debit_amount: 0, credit_amount: Math.abs(net) });
    await insert("accounting_posting_requests", {
      company_id: w.companyId,
      voucher_id: id,
      source_type: CLOSED_POS_PRICE_SOURCE,
      source_id: source,
      idempotency_key: source,
      request_fingerprint: "f",
    });
    await saleLine(id, { total_sales: net, profit: net, ...over.line });
    return id;
  }
  const voucher = { id: sale, companyId: w.companyId, locationId: w.locationId, isCreditSale: false };
  const read = () => readClosedPosPriceState(db, voucher, original);
  /** The refusal after `change`, which is undone again. */
  const refusal = async (change: () => Promise<unknown>) => {
    await w.q("SAVEPOINT change");
    await change();
    const error: unknown = await read().then(
      () => null,
      (caught: unknown) => caught
    );
    await w.q("ROLLBACK TO SAVEPOINT change");
    if (!(error instanceof ClosedPosPriceError)) throw error ?? new Error("the sale was read without a refusal");
    return error.message;
  };
  return { insert, cash, revenue, stockItem, sale, debit, credit, entry, original, correction, voucher, read, refusal };
}
type Sale = Awaited<ReturnType<typeof closedSale>>;
const withSale = (work: (w: ReportWorld, s: Sale) => Promise<void>) => () =>
  withReportWorld(async (w) => work(w, await closedSale(w)));

describe("the payment of a closed sale", () => {
  it(
    "is read only from one clear USD payment and one revenue entry",
    withSale(async (w, s) => {
      expect(await s.read()).toMatchObject({
        total: "20.00",
        revision: 0,
        revenueAccountId: s.revenue,
        isCreditSale: false,
        payment: { ledgerAccountId: s.cash, bankAccountId: null, customerId: null },
      });
      const set = (id: number, statement: string, value: unknown) => () => w.q(statement, [value, id]);
      const notClear = "Sale has no unambiguous USD payment and revenue pair";
      const mixed = "Sale contains ambiguous financial lines";
      expect(
        await s.refusal(() => s.entry(s.sale, { ledger_account_id: s.cash, debit_amount: 1, credit_amount: 0 }))
      ).toBe(notClear);
      expect(await s.refusal(set(s.debit, "UPDATE voucher_entries SET debit_amount = $1 WHERE id = $2", 19))).toBe(
        notClear
      );
      expect(
        await s.refusal(set(s.debit, "UPDATE voucher_entries SET transaction_currency = $1 WHERE id = $2", "ZMW"))
      ).toBe(notClear);
      const supplier = await s.insert("suppliers", {
        company_id: w.companyId,
        code: `${w.tag}P`,
        legal_name: "P",
        email: "p@example.com",
      });
      expect(
        await s.refusal(set(s.credit, "UPDATE voucher_entries SET supplier_id = $1 WHERE id = $2", supplier))
      ).toBe(notClear);
      const customer = await s.insert("customers", { company_id: w.companyId, code: `${w.tag}K`, legal_name: "K" });
      expect(
        await s.refusal(set(s.credit, "UPDATE voucher_entries SET customer_id = $1 WHERE id = $2", customer))
      ).toBe(mixed);
      await expect(readClosedPosPriceState(db, s.voucher, [{ ...s.original[0], totalSales: "19.00" }])).rejects.toThrow(
        "Original sale lines do not equal posted revenue"
      );
    })
  );
});

describe("the corrections of a closed sale", () => {
  it(
    "add up in order, and a replacement takes over the payment",
    withSale(async (w, s) => {
      const first = await s.correction(`${s.sale}:0`, 4);
      expect(await s.read()).toMatchObject({ revision: first, total: "24.00", lines: [{ sellingPrice: "12.000000" }] });
      const reversal = await s.correction(`${s.sale}:${first}:reverse`, -24, {
        line: { quantity: -2, total_cost: -12, value_moved: -12 },
      });
      expect(await s.refusal(async () => undefined)).toBe("Missing replacement correction");
      expect(await s.refusal(() => s.correction(`${s.sale}:${first}`, 4))).toBe("Missing replacement correction");
      expect(await s.refusal(() => s.correction(`${s.sale}:${first}:reverse:x`, 4))).toBe(
        "Unknown correction revision"
      );
      const other = await w.ledger("Other sales", "Income");
      expect(await s.refusal(() => s.correction(`${s.sale}:${first}:replace`, 30, { account: other }))).toBe(
        "Correction ledger and sales rows differ"
      );
      const replacement = await s.correction(`${s.sale}:${first}:replace`, 30, {
        voucher: { is_credit_sale: true },
        line: { quantity: 2, selling_price: 15, total_cost: 12, value_moved: 12 },
      });
      expect(replacement).toBeGreaterThan(reversal);
      expect(await s.read()).toMatchObject({
        revision: replacement,
        total: "30.00",
        isCreditSale: true,
        cancelled: false,
      });
    })
  );

  it(
    "are refused when a linked voucher is incomplete, out of order or not its own amount",
    withSale(async (w, s) => {
      const next = `${s.sale}:0`;
      const incomplete = "Incomplete closed-sale correction evidence";
      for (const voucher of [
        { source_module: "OTHER" },
        { optional: true },
        { deleted_at: "2026-10-02" },
        { location_id: null },
        { reversal_of_voucher_id: s.sale },
      ]) {
        expect(await s.refusal(() => s.correction(next, 4, { voucher }))).toBe(incomplete);
      }
      expect(await s.refusal(() => s.correction(next, 4, { line: { value_moved: null } }))).toBe(incomplete);
      expect(await s.refusal(() => s.correction(`${s.sale}:77`, 4))).toBe("Correction history revision mismatch");
      const differ = "Correction ledger and sales rows differ";
      expect(await s.refusal(() => s.correction(next, 4, { line: { total_sales: 5 } }))).toBe(differ);
      expect(await s.refusal(() => s.correction(next, 4, { voucher: { total_amount: 5 } }))).toBe(differ);
      expect(await s.refusal(() => s.correction(`${next}:reverse`, 4))).toBe("Invalid reversal chain");
      expect(await s.refusal(() => s.correction(`${next}:replace`, 4))).toBe("Invalid replacement chain");
      expect(await s.refusal(() => s.correction(`${next}:other`, 4))).toBe("Unknown correction revision");
    })
  );

  it(
    "open the editor only for an administrator, a live USD sale and a closed period",
    withSale(async (w, s) => {
      expect(["Owner", "Developer", "Manager", undefined].map(canCorrectClosedPosPrice)).toEqual([
        true,
        true,
        false,
        false,
      ]);
      const load = async () => {
        const row = await db.query.vouchers.findFirst({ where: (v, { eq }) => eq(v.id, s.sale) });
        if (!row) throw new Error("sale missing");
        return row;
      };
      const row = await load();
      expect(await readClosedPosPriceEditor(row, s.original, "Admin")).toBeNull();
      await s.insert("fiscal_period_closures", {
        company_id: w.companyId,
        period_start_date: "2026-01-01",
        period_end_date: "2026-01-31",
        status: "CLOSED",
        closed_by_user_id: w.userId,
        closing_voucher_id: await w.voucher("Journal", "2026-01-31"),
        retained_earnings_account_id: await w.ledger("Retained", "Equity"),
        total_income: 20,
        total_expense: 0,
        net_income: 20,
      });
      const closed = await readClosedPosPriceEditor(row, s.original, "Admin");
      expect(closed).toMatchObject({ total: "20.00", closedThrough: "2026-01-31" });
      expect(await readClosedPosPriceEditor(row, s.original, "Manager")).toBeNull();
      expect(await readClosedPosPriceEditor(row, [], "Admin")).toBeNull();
      for (const over of [
        { optional: true },
        { currency: "ZMW" },
        { voucherType: "Receipt" },
        { reversalOfVoucherId: 1 },
      ]) {
        expect(await readClosedPosPriceEditor({ ...row, ...over }, s.original, "Admin")).toBeNull();
      }
      const wrongLines = [{ ...s.original[0], totalSales: "1.00" }];
      expect(await readClosedPosPriceEditor(row, wrongLines, "Admin")).toBeNull();
    })
  );
});
