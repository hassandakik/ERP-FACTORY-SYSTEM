/**
 * Read-only manual FX correction preflight
 * (getManualFxCorrectionPreflight in
 * server/services/accounting/manual-fx-correction-preflight/manualFxCorrectionPreflight.ts) for the account
 * shapes the Zambia fixture does not have, against a rolled-back company.
 *
 * Pinned: invalid ids are refused before any query; a missing voucher reports
 * not_found with empty figures; native USD lines on bank accounts, customers
 * and cash ledgers are all treated as monetary, but accounts without a valued
 * foreign holding (USD-only, or a currency with no rate) are left unresolved
 * and block the correction; the preflight writes nothing.
 */
import { describe, expect, it } from "vitest";

import { runInCompanyPostingScope } from "../server/services/accounting/scheduledPostingScope";
import { getManualFxCorrectionPreflight } from "../server/services/accounting/manual-fx-correction-preflight/manualFxCorrectionPreflight";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const AT = "2026-11-19";

type Line = {
  ledger?: number;
  bank?: number;
  customer?: number;
  debit: string;
  credit: string;
  currency?: string;
  native?: string;
  rate?: string;
};

async function voucher(w: FactoryWorld, number: string, lines: Line[]) {
  const id = await w.one(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, currency)
     VALUES ($1, $2, 'Journal', $3, 0, 'USD') RETURNING id`,
    [w.companyId, `${w.tag}${number}`, AT]
  );
  for (const line of lines) {
    const foreign = line.currency && line.currency !== "USD";
    await w.q(
      `INSERT INTO voucher_entries
       (voucher_id, ledger_account_id, bank_account_id, customer_id, debit_amount, credit_amount,
        transaction_currency, transaction_debit_amount, transaction_credit_amount,
        base_debit_amount, base_credit_amount, historical_exchange_rate, rate_convention)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $5, $6, $10, $11)`,
      [
        id,
        line.ledger ?? null,
        line.bank ?? null,
        line.customer ?? null,
        line.debit,
        line.credit,
        line.currency ?? "USD",
        foreign ? (line.debit === "0" ? "0" : line.native) : line.debit,
        foreign ? (line.credit === "0" ? "0" : line.native) : line.credit,
        foreign ? line.rate : "1",
        foreign ? "TRANSACTION_PER_BASE" : "IDENTITY",
      ]
    );
  }
  return id;
}

async function ledger(w: FactoryWorld, code: string, type: string, name = code) {
  return w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, $3, $4) RETURNING id`,
    [w.companyId, code.startsWith("FX") ? code : `${w.tag}${code}`, name, type]
  );
}

async function rowCounts(w: FactoryWorld) {
  const [row] = await w.q<{ vouchers: number; entries: number }>(
    `SELECT (SELECT count(*)::int FROM vouchers WHERE company_id = $1) AS vouchers,
            (SELECT count(*)::int FROM voucher_entries e JOIN vouchers v ON v.id = e.voucher_id
              WHERE v.company_id = $1) AS entries`,
    [w.companyId]
  );
  return row;
}

const preflight = (w: FactoryWorld, voucherId: number) =>
  runInCompanyPostingScope(w.companyId, () => getManualFxCorrectionPreflight(w.companyId, voucherId));

describe("manual FX correction preflight", () => {
  it("refuses invalid ids before reading anything", async () => {
    for (const [companyId, voucherId] of [
      [0, 1],
      [1, 0],
      [1.5, 1],
      [1, Number.NaN],
    ]) {
      await expect(getManualFxCorrectionPreflight(companyId, voucherId)).rejects.toThrow("FX_CORRECTION_INVALID_ID");
    }
  });

  it("reports a missing voucher as not_found with empty figures", async () => {
    await withFactoryWorld(async (w) => {
      const result = await preflight(w, 2_000_000_000);
      expect(result).toMatchObject({
        status: "not_found",
        blockers: ["VOUCHER_NOT_FOUND"],
        voucherNumber: null,
        voucherDate: null,
        fxCounterAccount: null,
        manualFxCounterDebitUsd: "0.00",
        manualCashMovementUsd: "0.00",
        candidates: [],
        candidateNetAdjustmentUsd: "0.00",
        readOnly: true,
      });
    });
  });

  it("treats bank, customer and cash USD lines as monetary but leaves unvalued accounts unresolved", async () => {
    await withFactoryWorld(async (w) => {
      const usdCash = await ledger(w, "USDC", "Cash", "USD only cash");
      const kwachaCash = await ledger(w, "ZMWC", "Cash", "Kwacha cash");
      const sales = await ledger(w, "SALE", "Income");
      const counter = await ledger(w, "FX-REVALUATION", "Indirect Expense", "FX Revaluation Gain/Loss");
      const bank = await w.one(
        `INSERT INTO bank_accounts (company_id, code, name, bank_name, account_number)
         VALUES ($1, $2, 'Bank', 'Bank', '1') RETURNING id`,
        [w.companyId, `${w.tag}BK`]
      );
      const customer = await w.one(
        `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Customer') RETURNING id`,
        [w.companyId, `${w.tag}CU`]
      );
      await voucher(w, "USD-IN", [
        { ledger: usdCash, debit: "100.00", credit: "0" },
        { ledger: sales, debit: "0", credit: "100.00" },
      ]);
      // ZMW with no company rate on file: the account cannot be valued.
      await voucher(w, "ZMW-IN", [
        { ledger: kwachaCash, debit: "10.00", credit: "0", currency: "ZMW", native: "209", rate: "20.9" },
        { ledger: sales, debit: "0", credit: "10.00", currency: "ZMW", native: "209", rate: "20.9" },
      ]);
      const manual = await voucher(w, "MANUAL", [
        { ledger: usdCash, debit: "0", credit: "4.00" },
        { ledger: kwachaCash, debit: "0", credit: "1.00" },
        { bank, debit: "0", credit: "3.00" },
        { customer, debit: "0", credit: "2.00" },
        { ledger: counter, debit: "10.00", credit: "0" },
      ]);
      const before = await rowCounts(w);

      const result = await preflight(w, manual);
      expect(result).toMatchObject({
        voucherId: manual,
        voucherNumber: `${w.tag}MANUAL`,
        voucherDate: AT,
        status: "blocked",
        fxCounterAccount: { id: counter, code: "FX-REVALUATION", type: "Indirect Expense" },
        manualFxCounterDebitUsd: "10.00",
        manualCashMovementUsd: "-10.00",
        candidates: [],
        candidateNetAdjustmentUsd: "0.00",
      });
      expect(result.blockers).toEqual(
        expect.arrayContaining(["VOUCHER_NOT_MANUAL_JOURNAL", "MONETARY_FX_UNRESOLVED", "NO_FX_CORRECTION_CANDIDATES"])
      );
      expect(result.blockers).not.toContain("LEGACY_NATIVE_USD_LINES_MISSING");
      expect(result.blockers).not.toContain("FX_COUNTER_ACCOUNT_MISSING");
      expect(await rowCounts(w)).toEqual(before);
    });
  });

  it("reports a voucher without an FX counter-line", async () => {
    await withFactoryWorld(async (w) => {
      const cash = await ledger(w, "C", "Cash");
      const income = await ledger(w, "I", "Income");
      const plain = await voucher(w, "PLAIN", [
        { ledger: cash, debit: "5.00", credit: "0" },
        { ledger: income, debit: "0", credit: "5.00" },
      ]);
      const result = await preflight(w, plain);
      expect(result.fxCounterAccount).toBeNull();
      expect(result.manualFxCounterDebitUsd).toBe("0.00");
      expect(result.blockers).toContain("FX_COUNTER_ACCOUNT_MISSING");
      expect(result.status).toBe("blocked");
    });
  });
});
