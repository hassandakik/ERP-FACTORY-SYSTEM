/**
 * Multi-currency amount rules (pure functions), the schema columns, triggers
 * and archived migrations behind them. The runtime behaviour is exercised
 * elsewhere: separate native buckets, locked historical values, provisional
 * legacy lines and the 409 report guard in tests/multi-currency-legacy-safety.test.ts;
 * the backfill script in tests/backfill-voucher-entry-currency-script.test.ts;
 * voucher-line currency edits in tests/voucher-entry-currency-edit-coverage.test.ts;
 * never guessing an opening currency in tests/account-currency-route-behavior.test.ts;
 * the resolution routes and screen in tests/opening-balance-resolution-routes-coverage.test.ts
 * and tests/ui/historical-opening-resolver.test.tsx; the live-only monetary
 * overlay in tests/monetary-fx-reconciliation.test.ts and
 * tests/monetary-fx-valuation.database.test.ts.
 */
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  normalizeCurrencyCode,
  normalizeVoucherEntryAmounts,
  RateConvention,
} from "../server/services/accounting/currencyAmounts";
import { normalizeOpeningBalanceCurrency } from "../server/services/accounting/openingBalanceCurrency";
import { summarizeAccountStatementCurrency } from "../server/services/accounting/account/accountStatementCurrency";
import { functionDefinition, hasColumn, triggerDefinition } from "./helpers/schemaManifest";
import { readModuleFamily } from "../scripts/lib/readModuleFamily.mjs";

const root = path.resolve(process.cwd());
const read = (relativePath: string) => readModuleFamily(path.join(root, relativePath));

describe("multi-currency historical amount rules", () => {
  it("stores CFA as the project currency identifier", () => {
    expect(normalizeCurrencyCode("CFA")).toBe("CFA");
    expect(normalizeCurrencyCode("xof")).toBe("CFA");
  });

  it("preserves the native CFA amount and stores legacy debit as historical USD base", () => {
    const entry = normalizeVoucherEntryAmounts({
      transactionCurrency: "CFA",
      baseCurrency: "USD",
      transactionDebitAmount: "6000000",
      transactionCreditAmount: "0",
      historicalRate: "600",
    });

    expect(entry.transactionCurrency).toBe("CFA");
    expect(entry.transactionDebitAmount).toBe("6000000.000000");
    expect(entry.historicalExchangeRate).toBe("600.0000000000");
    expect(entry.rateConvention).toBe(RateConvention.TRANSACTION_PER_BASE);
    expect(entry.baseDebitAmount).toBe("10000.000000");
    expect(entry.debitAmount).toBe("10000.000000");
  });

  it("keeps historical sales and expenses independent of a later current rate", () => {
    const sale = normalizeVoucherEntryAmounts({
      transactionCurrency: "CFA",
      baseCurrency: "USD",
      transactionDebitAmount: "0",
      transactionCreditAmount: "6000000",
      historicalRate: "600",
    });
    const expense = normalizeVoucherEntryAmounts({
      transactionCurrency: "CFA",
      baseCurrency: "USD",
      transactionDebitAmount: "1200000",
      transactionCreditAmount: "0",
      historicalRate: "600",
    });

    expect(sale.baseCreditAmount).toBe("10000.000000");
    expect(expense.baseDebitAmount).toBe("2000.000000");
    expect(Number(sale.baseCreditAmount) - Number(expense.baseDebitAmount)).toBe(8000);
  });

  it("uses identity storage for USD", () => {
    const entry = normalizeVoucherEntryAmounts({
      transactionCurrency: "USD",
      baseCurrency: "USD",
      transactionDebitAmount: "1250.25",
      transactionCreditAmount: "0",
      historicalRate: null,
    });

    expect(entry.rateConvention).toBe(RateConvention.IDENTITY);
    expect(entry.historicalExchangeRate).toBe("1.0000000000");
    expect(entry.transactionDebitAmount).toBe("1250.250000");
    expect(entry.baseDebitAmount).toBe("1250.250000");
    expect(entry.debitAmount).toBe("1250.250000");
  });

  it("refuses a missing historical rate for CFA", () => {
    expect(() =>
      normalizeVoucherEntryAmounts({
        transactionCurrency: "CFA",
        baseCurrency: "USD",
        transactionDebitAmount: "600000",
        transactionCreditAmount: "0",
        historicalRate: null,
      })
    ).toThrow(/valid positive rate/i);
  });
});

describe("opening balance currency rules", () => {
  it("stores a CFA opening balance with separate native and historical USD values", () => {
    const opening = normalizeOpeningBalanceCurrency({
      openingBalance: "6000000",
      openingBalanceCurrency: "CFA",
      openingBalanceHistoricalRate: "600",
      baseCurrency: "USD",
    });

    expect(opening).toEqual({
      openingBalanceNativeAmount: "6000000.000000",
      openingBalanceCurrency: "CFA",
      openingBalanceHistoricalRate: "600.0000000000",
      openingBalanceBaseAmount: "10000.000000",
    });
  });

  it("stores a USD opening balance as identity", () => {
    const opening = normalizeOpeningBalanceCurrency({
      openingBalance: "1250.25",
      openingBalanceCurrency: "USD",
      baseCurrency: "USD",
    });

    expect(opening).toEqual({
      openingBalanceNativeAmount: "1250.250000",
      openingBalanceCurrency: "USD",
      openingBalanceHistoricalRate: "1.0000000000",
      openingBalanceBaseAmount: "1250.250000",
    });
  });

  it("does not guess the currency of a non-zero opening balance", () => {
    expect(() =>
      normalizeOpeningBalanceCurrency({
        openingBalance: "1000",
        openingBalanceCurrency: null,
        baseCurrency: "USD",
      })
    ).toThrow(/requires its currency/i);
  });
});

describe("required database migrations", () => {
  // The live schema comes from migrations/ (manifest); the historical files that
  // introduced it are archived under migrations/archive/legacy/.
  const archived = (name: string) => read(`migrations/archive/legacy/${name}.sql`);

  it("adds all voucher-entry dual-currency columns", () => {
    for (const column of [
      "transaction_currency",
      "transaction_debit_amount",
      "transaction_credit_amount",
      "base_debit_amount",
      "base_credit_amount",
      "historical_exchange_rate",
      "rate_convention",
    ]) {
      expect(hasColumn("voucher_entries", column), column).toBe(true);
    }
    expect(archived("20260720_002_voucher_entry_currency_fields")).not.toMatch(/UPDATE\s+voucher_entries/i);
  });

  it("adds ledger and bank opening-balance metadata", () => {
    for (const table of ["ledger_accounts", "bank_accounts"]) {
      for (const column of [
        "opening_balance_currency",
        "opening_balance_historical_rate",
        "opening_balance_base_amount",
      ]) {
        expect(hasColumn(table, column), `${table}.${column}`).toBe(true);
      }
    }
  });

  it("adds native opening and fixed-asset acquisition metadata", () => {
    for (const table of ["customers", "suppliers", "employees"]) {
      expect(hasColumn(table, "opening_balance_native_amount"), table).toBe(true);
    }
    for (const column of ["purchase_native_amount", "purchase_historical_rate", "purchase_base_amount"]) {
      expect(hasColumn("fixed_assets", column), column).toBe(true);
    }
    expect(archived("20260720_006_entity_opening_and_asset_currency")).not.toMatch(
      /UPDATE\s+(customers|suppliers|employees|fixed_assets)/i
    );
  });

  it("normalizes new USD/CFA writes and synchronizes legacy updates", () => {
    expect(triggerDefinition("voucher_entries", "voucher_entries_normalize_currency_before_write")).toMatch(
      /BEFORE INSERT OR UPDATE OF voucher_id, debit_amount, credit_amount/i
    );
    const fn = functionDefinition("normalize_voucher_entry_currency_amounts");
    expect(fn).toContain("ROUND(raw_debit / voucher_rate, 6)");
    expect(fn).toContain("NEW.debit_amount := NEW.base_debit_amount");
    expect(fn).toMatch(/already locked rate\/convention/i);
    // Other currencies are never guessed: since v2 (deployed) a new line without
    // native amounts is refused instead of being left unresolved.
    expect(fn).toMatch(/Any other currency needs its native amounts[\s\S]*never guesses one/i);
    expect(fn).toContain("VOUCHER_LINE_NATIVE_AMOUNT_REQUIRED");
  });

  it("registers every new migration in the (archived) Drizzle journal", () => {
    const journal = read("migrations/archive/legacy/meta/_journal.json");
    expect(journal).toContain("20260720_002_voucher_entry_currency_fields");
    expect(journal).toContain("20260720_003_ledger_account_opening_balance_currency");
    expect(journal).toContain("20260720_004_bank_account_opening_balance_currency");
    expect(journal).toContain("20260720_005_voucher_entry_currency_normalization_trigger");
    expect(journal).toContain("20260720_006_entity_opening_and_asset_currency");
  });
});

describe("legacy history safety", () => {
  it("returns separate native buckets and marks unresolved legacy rows provisional", () => {
    const summary = summarizeAccountStatementCurrency([
      {
        debitAmount: "100.000000",
        creditAmount: "0",
        transactionCurrency: "USD",
        transactionDebitAmount: "100.000000",
        baseDebitAmount: "100.000000",
        baseCreditAmount: "0",
      },
      {
        debitAmount: "600000.000000",
        creditAmount: "0",
        currency: "CFA",
        transactionCurrency: "CFA",
        transactionDebitAmount: "600000.000000",
        baseDebitAmount: "1000.000000",
        baseCreditAmount: "0",
      },
      { debitAmount: "500000", creditAmount: "0", currency: "CFA" },
    ]);

    expect(summary.nativeDebitByCurrency).toEqual({ USD: "100.000000", CFA: "600000.000000" });
    expect(summary.historicalBaseDebitTotal).toBe("1100.000000");
    expect(summary.unresolvedEntryCount).toBe(1);
    expect(summary.totalsProvisional).toBe(true);
  });
});
