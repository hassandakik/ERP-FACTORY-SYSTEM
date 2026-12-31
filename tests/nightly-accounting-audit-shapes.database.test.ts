/** The nightly accounting audit reads correct postings as correct and still reports the wrong ones. */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { auditPhase3Accounting } from "../server/services/accounting/accounting-audit/accountingAudit";
import { loadDatabasePhase3AccountingAudit } from "../server/services/accounting/scheduled-convergence-reconciliation/databaseAccountingAudit";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

type Line = {
  account: number;
  debit?: string;
  credit?: string;
  /** Amount in the line's own currency, when that is not USD. */
  local?: string;
};

function rateConvention(local: string | undefined): string {
  if (local === undefined) return "IDENTITY";
  return local === "0" ? "BASE_ONLY_REVALUATION" : "TRANSACTION_PER_BASE";
}

async function setup(w: FactoryWorld) {
  let seq = 0;
  const account = (type: string) =>
    w.one(`INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, $3, $4) RETURNING id`, [
      w.companyId,
      `A${++seq}-${w.tag}`,
      `${type} ${seq}`,
      type,
    ]);
  const accounts = {
    cash: await account("Cash"),
    agent: await account("Loans"),
    expense: await account("Indirect Expense"),
    income: await account("Income"),
  };
  const voucher = async (
    type: string,
    total: string,
    lines: Line[],
    over: { currency?: string; deleted?: boolean } = {}
  ) => {
    const id = await w.one(
      `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount, currency, deleted_at)
       VALUES ($1, $2, $3, '2026-12-02', $4, $5, $6) RETURNING id`,
      [w.companyId, type, `AUD-${++seq}-${w.tag}`, total, over.currency ?? "USD", over.deleted ? "2026-12-03" : null]
    );
    for (const { account: ledger, debit = "0", credit = "0", local } of lines) {
      await w.q(
        `INSERT INTO voucher_entries (company_id, voucher_id, ledger_account_id, debit_amount, credit_amount,
           base_debit_amount, base_credit_amount, transaction_currency, transaction_debit_amount, transaction_credit_amount,
           historical_exchange_rate, rate_convention)
         VALUES ($1, $2, $3, $4, $5, $4, $5, $6, $7, $8, $9, $10)`,
        [
          w.companyId,
          id,
          ledger,
          debit,
          credit,
          local === undefined ? "USD" : "ZMW",
          debit === "0" ? "0" : (local ?? debit),
          credit === "0" ? "0" : (local ?? credit),
          local === undefined ? "1" : "21.5",
          rateConvention(local),
        ]
      );
    }
    return id;
  };
  const item = await w.one(
    `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Shirts', 'BALE') RETURNING id`,
    [w.companyId, `I-${w.tag}`]
  );
  const move = (source: string, voucherId: number, quantity: string, cost: string) =>
    w.q(
      `INSERT INTO canonical_stock_movements (company_id, stock_item_id, location_id, quantity_delta, unit_cost,
         movement_kind, source_type, source_id, idempotency_key, occurred_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())`,
      [
        w.companyId,
        item,
        w.locationId,
        quantity,
        cost,
        quantity.startsWith("-") ? "issue" : "adjustment",
        source,
        String(voucherId),
        `${source}:${voucherId}:${++seq}`,
      ]
    );
  const sale = async (quantity: string, cost: string, deleted = false) => {
    const lines = [
      { account: accounts.cash, debit: "100" },
      { account: accounts.income, credit: "100" },
    ];
    const id = await voucher("Sales", "100", lines, { deleted });
    if (!deleted) {
      await w.q(
        `INSERT INTO sales_items (voucher_id, stock_item_id, quantity, selling_price, cost_price, total_sales, total_cost, profit)
         VALUES ($1, $2, $3, 1, 1, 100, $4, 0)`,
        [id, item, quantity, cost]
      );
    }
    return id;
  };
  const issues = async () => {
    const snapshot = await db.transaction((tx) => loadDatabasePhase3AccountingAudit({ tx, companyId: w.companyId }));
    return auditPhase3Accounting(snapshot)
      .issues.filter((issue) => issue.domain !== "stock")
      .map((issue) => `${issue.identity} ${issue.code}`);
  };
  return { ...accounts, voucher, sale, move, issues };
}

const world = (work: (s: Awaited<ReturnType<typeof setup>>) => Promise<void>) =>
  withFactoryWorld(async (w) => work(await setup(w)), { companyType: "erp" });

describe("nightly accounting audit", () => {
  it("accepts foreign-currency headers in USD or in their own currency", () =>
    world(async (s) => {
      const lines = [
        { account: s.expense, debit: "860", local: "18490" },
        { account: s.cash, credit: "860", local: "18490" },
      ];
      await s.voucher("Payment", "860", lines, { currency: "ZMW" });
      await s.voucher("Payment", "18490", lines, { currency: "ZMW" });
      // A revaluation changes the USD value of kwacha cash and no kwacha.
      await s.voucher("Journal", "45.63", [
        { account: s.expense, debit: "45.63" },
        { account: s.cash, credit: "45.63", local: "0" },
      ]);
      expect(await s.issues()).toEqual([]);

      const wrong = await s.voucher("Payment", "500", lines, { currency: "ZMW" });
      expect(await s.issues()).toEqual([
        `voucher:${wrong} VOUCHER_DEBIT_TOTAL_MISMATCH`,
        `voucher:${wrong} VOUCHER_CREDIT_TOTAL_MISMATCH`,
        `payment:${wrong} PAYMENT_CASH_CREDIT_MISMATCH`,
      ]);
    }));

  it("accepts a payment through an agent's account and reports one that moves nothing", () =>
    world(async (s) => {
      await s.voucher("Payment", "7189", [
        { account: s.expense, debit: "7189" },
        { account: s.agent, credit: "7189" },
      ]);
      expect(await s.issues()).toEqual([]);

      const nothing = await s.voucher("Receipt", "300", [
        { account: s.agent, debit: "300" },
        { account: s.agent, credit: "300" },
      ]);
      const partCash = await s.voucher("Payment", "80", [
        { account: s.expense, debit: "80" },
        { account: s.cash, credit: "50" },
        { account: s.agent, credit: "30" },
      ]);
      expect(await s.issues()).toEqual([
        `payment:${nothing} PAYMENT_HAS_NO_EFFECT`,
        `payment:${partCash} PAYMENT_CASH_CREDIT_MISMATCH`,
      ]);
    }));

  it("counts returned goods and imported credit sales, and reports goods that never came back", () =>
    world(async (s) => {
      const returned = await s.sale("3", "0", true);
      await s.move("pos-sale", returned, "-3", "53.207273");
      await s.move("voucher_delete_pos_sale", returned, "3", "53.21");
      const imported = await s.sale("650", "3250");
      await s.move("credit-sales-import", imported, "-650", "5");
      const rounded = await s.sale("2", "10.01");
      await s.move("pos-sale", rounded, "-2", "5.0025");
      expect(await s.issues()).toEqual([]);

      const lost = await s.sale("2", "0", true);
      await s.move("pos-sale", lost, "-2", "162.16");
      const short = await s.sale("5", "50");
      await s.move("pos-sale", short, "-4", "10");
      const cost = await s.sale("1", "10.05");
      await s.move("pos-sale", cost, "-1", "10");
      expect(await s.issues()).toEqual([
        `sale:${lost} CANCELLED_SALE_INVENTORY_NOT_REVERSED`,
        `sale:${lost} CANCELLED_SALE_VALUE_NOT_REVERSED`,
        `sale:${short} SALE_INVENTORY_QUANTITY_MISMATCH`,
        `sale:${short} SALE_COGS_INVENTORY_VALUE_MISMATCH`,
        `sale:${cost} SALE_COGS_INVENTORY_VALUE_MISMATCH`,
      ]);
    }));
});
