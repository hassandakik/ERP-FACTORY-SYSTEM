/**
 * Pure line planning of the audited statement handover
 * (server/services/accounting/accountMigration/statementHandoverPlan.ts):
 * which lines may be handed over, how foreign-currency and legacy lines are
 * copied and reversed, per-currency totals and the master opening carry.
 */
import { describe, expect, it } from "vitest";
import {
  assertHandoverLine,
  currencyTotals,
  mirrorEntries,
  openingEntries,
  reversalEntries,
  type HandoverSourceLine,
  type HandoverTargets,
} from "../server/services/accounting/accountMigration/statementHandoverPlan";
import { AccountMigrationConflict } from "../server/services/accounting/accountMigration/accountMigrationConflict";

const targets: HandoverTargets = {
  originalAccountId: 10,
  originalCustomerId: 20,
  successorAccountId: 11,
  successorCustomerId: 21,
};
const line = (overrides: Partial<HandoverSourceLine> = {}): HandoverSourceLine => ({
  id: 1,
  voucherId: 100,
  ledgerAccountId: 10,
  customerId: null,
  bankAccountId: null,
  supplierId: null,
  employeeId: null,
  fixedAssetId: null,
  factorySupplierId: null,
  debitAmount: "50.00",
  creditAmount: "0",
  narration: null,
  transactionCurrency: null,
  transactionDebitAmount: null,
  transactionCreditAmount: null,
  baseDebitAmount: null,
  baseCreditAmount: null,
  historicalExchangeRate: null,
  rateConvention: null,
  ...overrides,
});

describe("assertHandoverLine", () => {
  it("accepts a ledger line, a ledger line of the customer and a customer-only line", () => {
    expect(() => assertHandoverLine(line(), targets)).not.toThrow();
    expect(() => assertHandoverLine(line({ customerId: 20 }), targets)).not.toThrow();
    expect(() => assertHandoverLine(line({ ledgerAccountId: null, customerId: 20 }), targets)).not.toThrow();
  });

  it.each([
    ["another ledger account", { ledgerAccountId: 99 }],
    ["another customer", { customerId: 77 }],
    ["a customer-only line of another customer", { ledgerAccountId: null, customerId: 77 }],
    ["a bank target", { bankAccountId: 5 }],
    ["a factory supplier target", { factorySupplierId: 5 }],
  ])("refuses %s", (_label, overrides) => {
    expect(() => assertHandoverLine(line(overrides), targets)).toThrow(/cannot copy exactly/);
  });

  it("refuses a customer-only line when the account has no customer", () => {
    expect(() =>
      assertHandoverLine(line({ ledgerAccountId: null, customerId: 20 }), { ...targets, originalCustomerId: null })
    ).toThrow(AccountMigrationConflict);
  });

  it("requires exactly one of debit or credit", () => {
    expect(() => assertHandoverLine(line({ debitAmount: "0", creditAmount: null }), targets)).toThrow(/exactly one/);
    expect(() => assertHandoverLine(line({ debitAmount: "5", creditAmount: "5" }), targets)).toThrow(/exactly one/);
  });
});

describe("mirror and reversal entries", () => {
  it("copies a legacy USD debit onto the successor at an identity rate and clears it", () => {
    const [copy, clearing] = mirrorEntries([line({ customerId: 20, narration: "Invoice 7" })], targets, 900);
    expect(copy).toMatchObject({
      ledgerAccountId: 11,
      customerId: 21,
      debitAmount: "50",
      creditAmount: "0",
      narration: "Invoice 7",
      transactionCurrency: "USD",
      transactionDebitAmount: "50",
      transactionCreditAmount: "0",
      historicalExchangeRate: "1.0000000000",
      rateConvention: "IDENTITY",
    });
    expect(clearing).toMatchObject({
      ledgerAccountId: 900,
      debitAmount: "0",
      creditAmount: "50",
      narration: "Statement handover clearing: Invoice 7",
    });
  });

  it("keeps a foreign credit's native amounts and rate when reversing it on the source", () => {
    const foreign = line({
      ledgerAccountId: null,
      customerId: 20,
      debitAmount: null,
      creditAmount: "10.00",
      transactionCurrency: "zmw",
      transactionDebitAmount: null,
      transactionCreditAmount: "250.00",
      baseCreditAmount: "10.00",
      historicalExchangeRate: "25.0000000000",
      rateConvention: "LOCAL_PER_USD",
    });
    const [copy] = mirrorEntries([foreign], targets, 900);
    expect(copy).toMatchObject({ ledgerAccountId: null, customerId: 21, creditAmount: "10" });
    const [reversal, clearing] = reversalEntries([foreign], 800, "Successor Ltd");
    expect(reversal).toMatchObject({
      ledgerAccountId: null,
      customerId: 20,
      debitAmount: "10",
      creditAmount: "0",
      narration: "Handed over to Successor Ltd",
      transactionCurrency: "ZMW",
      transactionDebitAmount: "250",
      transactionCreditAmount: "0",
      baseDebitAmount: "10",
      historicalExchangeRate: "25.0000000000",
      rateConvention: "LOCAL_PER_USD",
    });
    expect(clearing).toMatchObject({
      ledgerAccountId: 800,
      creditAmount: "10",
      narration: "Statement handover clearing",
    });
  });

  it("leaves a foreign line without a stored rate unrated", () => {
    const [copy] = mirrorEntries(
      [line({ transactionCurrency: "EUR", transactionDebitAmount: "45", baseDebitAmount: "50.00" })],
      targets,
      900
    );
    expect(copy).toMatchObject({ transactionCurrency: "EUR", historicalExchangeRate: null, rateConvention: null });
  });

  it("refuses a line whose base amounts differ from its posted amounts", () => {
    expect(() => mirrorEntries([line({ baseDebitAmount: "49.99" })], targets, 900)).toThrow(/base amounts/);
    expect(() => reversalEntries([line({ baseCreditAmount: "1" })], 800, "X")).toThrow(/base amounts/);
  });
});

describe("currencyTotals and the opening carry", () => {
  it("nets native and base amounts per currency, sorted by currency", () => {
    expect(
      currencyTotals([
        line({ transactionCurrency: "zmw", transactionDebitAmount: "250", debitAmount: "10" }),
        line({ transactionCurrency: "ZMW", transactionCreditAmount: "100", debitAmount: null, creditAmount: "4" }),
        line({ debitAmount: "7", creditAmount: null }),
        line({ debitAmount: null, creditAmount: null }),
      ])
    ).toEqual({
      USD: { native: "7.00", base: "7.00", lines: 2 },
      ZMW: { native: "150.00", base: "6.00", lines: 2 },
    });
  });

  it("has no opening carry for a zero opening balance", () => {
    expect(openingEntries("0.00", targets, { source: 800, destination: 900 }, "Opening", "Successor")).toBeNull();
  });

  it("moves a debit or credit opening balance with its clearing legs", () => {
    const debit = openingEntries("12.50", targets, { source: 800, destination: 900 }, "Opening", "Successor");
    expect(debit?.mirror.map((entry) => [entry.ledgerAccountId, entry.debitAmount, entry.creditAmount])).toEqual([
      [11, "12.5", "0"],
      [900, "0", "12.5"],
    ]);
    const credit = openingEntries("-3", targets, { source: 800, destination: 900 }, "Opening", "Successor");
    expect(credit?.reversal.map((entry) => [entry.ledgerAccountId, entry.debitAmount, entry.narration])).toEqual([
      [10, "3", "Handed over to Successor: Opening"],
      [800, "0", "Statement handover clearing: Opening"],
    ]);
  });
});
