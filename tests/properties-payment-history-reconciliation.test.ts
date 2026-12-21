import { describe, expect, it } from "vitest";
import { resolveHistoricalRentalLedgerAccounts } from "../client/src/pages/properties/config/historicalRentReportingPolicy";
import {
  accountBalanceHistoryBridge,
  sumPropertiesRentBalances,
  liveRentalLedgerHistoryTsv,
  propertiesAccountBalanceSplit,
  reconciledHistoryTsv,
  cashCents,
  nonCashCents,
  paymentHistoryTsv,
  receiptTotals,
  type ReceiptRow,
} from "../client/src/pages/properties/property-rental/paymentsReceiptMath";

const receipt = (id: number, amount: number, overrides: Partial<ReceiptRow> = {}): ReceiptRow => ({
  id,
  amount,
  paymentDate: "2026-10-26",
  postingStatus: "POSTED",
  voucherId: id,
  cashAccountId: 969,
  tenantName: "Example Tenant",
  unitNumber: "A1",
  locationGroup: "HMD LUBUMBASHI",
  // USD exports require recorded USD on every row (rentalCurrencyBasis): a
  // missing currency is unknown, not proof of USD.
  currency: "USD",
  ...overrides,
});

describe("Properties read-only payment history reconciliation", () => {
  it("resolves renamed ledgers by their verified identity within company 13", () => {
    const accounts = [
      { id: 969, code: "RENT-INC-1780397015358", name: "RENT CASH (ALREADY TAKEN)" },
      { id: 861, code: "TENANT-DEP-1776558450976", name: "Guarantees for Renters" },
      { id: 4134, code: "ALIKOLRENCAS", name: "Renamed ALI ledger" },
      { id: 9999, code: "OTHER", name: "TENANT DEPOSITS" },
      { id: 5000, code: "PROP-RENT-CASH", name: "Renamed cashbox" },
    ];
    const resolved = resolveHistoricalRentalLedgerAccounts(13, accounts);
    expect(resolved.withdrawal?.id).toBe(969);
    expect(resolved.deposits?.id).toBe(861);
    expect(resolved.ali?.id).toBe(4134);
    expect(resolved.cashbox?.id).toBe(5000);
    expect(resolveHistoricalRentalLedgerAccounts(1, accounts).deposits).toBeUndefined();
    expect(resolveHistoricalRentalLedgerAccounts(13, accounts.filter(a => a.id !== 861)).deposits).toBeUndefined();
    const ambiguous = resolveHistoricalRentalLedgerAccounts(13, [...accounts, { id: 5001, code: "PROP-RENT-CASH", name: "Duplicate" }]);
    expect(ambiguous.cashbox).toBeUndefined();
    expect(ambiguous.cashboxAmbiguous).toBe(true);
  });

  it("keeps the posted cash and deposit figures independent", () => {
    expect(propertiesAccountBalanceSplit(32039500, 2510000, 500000)).toEqual({
      rentAndCashBalance: 32539500,
      depositBalance: 2510000,
      accountSum: 35049500,
    });
    expect(propertiesAccountBalanceSplit(null, 2510000, 500000).depositBalance).toBe(2510000);
    expect(propertiesAccountBalanceSplit(32039500, null, 500000).rentAndCashBalance).toBe(32539500);
  });

  const rows = [
    receipt(1, 320395, { notes: "Historical rent" }),
    receipt(2, 23700, { notes: "Guarantee Received" }),
    receipt(3, 6400, { paymentDate: "2026-10-30", cashAccountId: 4134 }),
    receipt(-16841, 1400, {
      paymentDate: "2026-10-30",
      voucherId: 16841,
      cashAccountId: 4134,
      receiptKind: "GUARANTEE_DEPOSIT",
      notes: "[Guarantee Received] KOLWEZI/KOLWEZI A3",
      readOnly: true,
    }),
    receipt(342, 800, {
      paymentDate: "2026-07-25",
      voucherId: null,
      cashAccountId: 859,
      notes: "Billing transition adjustment",
    }),
  ];

  it("reconciles $351,895 cash while preserving the $800 non-cash adjustment", () => {
    expect(receiptTotals(rows)).toEqual({
      cash: 35189500,
      nonCash: 80000,
      scheduled: 0,
      recorded: 35269500,
    });
    expect(cashCents(rows[3])).toBe(140000);
    expect(cashCents(rows[4])).toBe(0);
    expect(nonCashCents(rows[4])).toBe(80000);
  });

  it("splits the $353,295 historical account total into $328,195 cash-side and $25,100 deposits", () => {
    // Withdrawal through 26 Oct + full ALI cash ($6,400 rent + $1,400 guarantee cash).
    const split = propertiesAccountBalanceSplit(32039500, 2510000, 780000);
    expect(split).toEqual({
      rentAndCashBalance: 32819500,
      depositBalance: 2510000,
      accountSum: 35329500,
    });
    // Neither category is silently rebalanced if an actual ledger differs.
    expect(propertiesAccountBalanceSplit(32039500, 2510000, 780100).accountSum).toBe(35329600);
    expect(propertiesAccountBalanceSplit(null, 2510000, 780000).accountSum).toBeNull();
  });

  it("adds future cashbox entries without treating a guarantee deposit as unique cash twice", () => {
    const futureRows = [
      ...rows,
      receipt(1000, 100, {
        paymentDate: "2026-11-06",
        cashAccountId: 5000,
        receiptKind: "GUARANTEE_DEPOSIT",
      }),
      receipt(1001, 50, { paymentDate: "2026-11-06", cashAccountId: 5000 }),
    ];
    const bridge = accountBalanceHistoryBridge(futureRows, [4134, 5000]);
    expect(bridge.cashAndLiabilityOverlap).toBe(150000);
    expect(bridge.removeNonCashBilling).toBe(80000);
    expect(bridge.reconciledTotal).toBe(35354500);
    const split = propertiesAccountBalanceSplit(32039500, 2520000, 780000, 15000);
    expect(split.accountSum).toBe(35354500);
  });

  it("copies the same cash and noncash columns shown in the table", () => {
    const copied = paymentHistoryTsv(rows);
    const lines = copied.split("\n");
    expect(lines).toHaveLength(7);
    expect(lines[0]).toContain("Cash Received (USD)\tNon-cash Adjustment (USD)");
    expect(lines[4]).toContain("1400.00\t0.00");
    expect(lines[5]).toContain("0.00\t800.00");
    expect(lines[6]).toContain("351895.00\t800.00");
    expect(copied).toContain("Voucher-backed guarantee (read-only)");
  });

  it("does not treat scheduled entries or rent allocations without cash as receipts", () => {
    const scheduled = receipt(7, 1000, { postingStatus: "SCHEDULED", voucherId: null });
    const guaranteeAsRent = receipt(8, 400, { cashAccountId: null });
    expect(receiptTotals([scheduled, guaranteeAsRent])).toEqual({
      cash: 0,
      nonCash: 40000,
      scheduled: 100000,
      recorded: 140000,
    });
  });

  it("bridges the recorded history to the three-account total without inventing payments", () => {
    const bridge = accountBalanceHistoryBridge(rows, 4134);
    expect(bridge.history.recorded).toBe(35269500);
    expect(bridge.cashAndLiabilityOverlap).toBe(140000);
    expect(bridge.removeNonCashBilling).toBe(80000);
    expect(bridge.netAdjustment).toBe(60000);
    expect(bridge.reconciledTotal).toBe(35329500);
  });

  it("exports an auditable bridge and leaves the dated rows unmodified", () => {
    const before = JSON.stringify(rows);
    const tsv = reconciledHistoryTsv(rows, { aliCashLedgerId: 4134, threeAccountsTotal: 35329500 });
    const lines = tsv.split("\n");
    expect(tsv).toContain("Account Reconciliation (USD)");
    expect(tsv).toContain("ACCOUNT RECONCILIATION: GUARANTEE OVERLAP");
    expect(tsv).toContain("ACCOUNT RECONCILIATION: REMOVE NON-CASH BILLING");
    expect(tsv).toContain("NET RECONCILIATION ADJUSTMENT");
    expect(tsv).toContain("RECONCILED HISTORY + ADJUSTMENT");
    expect(lines.some((line) => line.includes("NET RECONCILIATION ADJUSTMENT") && line.endsWith("\t600.00"))).toBe(
      true
    );
    expect(lines.some((line) => line.includes("RECONCILED HISTORY + ADJUSTMENT") && line.endsWith("\t353295.00"))).toBe(
      true
    );
    expect(lines.some((line) => line.includes("UNRECONCILED DIFFERENCE") && line.endsWith("\t0.00"))).toBe(true);
    expect(JSON.stringify(rows)).toBe(before);
  });

  it("reports a residual instead of automatically forcing any arbitrary account total", () => {
    const tsv = reconciledHistoryTsv(rows, { aliCashLedgerId: 4134, threeAccountsTotal: 35379500 });
    expect(tsv.split("\n").some((line) => line.includes("UNRECONCILED DIFFERENCE") && line.endsWith("\t500.00"))).toBe(
      true
    );
  });

  it("escapes spreadsheet formulas in copied tenant names", () => {
    const text = paymentHistoryTsv([receipt(9, 1, { tenantName: "=CMD()\tnew-row" })]);
    expect(text).toContain("'=CMD() new-row");
  });
});

describe("current Properties ledger totals", () => {
  it("counts the Abo Rabih guarantee once and reports the same total as the warehouse cards", () => {
    const income = 38589500;
    const deposits = 2510000;
    expect(sumPropertiesRentBalances(income, deposits)).toBe(41099500);
    expect(sumPropertiesRentBalances(income, null)).toBeNull();
    expect(sumPropertiesRentBalances(null, deposits)).toBeNull();
    expect(sumPropertiesRentBalances(income, 0)).toBe(income);
    const rows = [
      { id: 1, amount: "409595", paymentDate: "2026-10-26", currency: "USD", voucherId: 1, cashAccountId: 969, postingStatus: "POSTED" },
      { id: -16841, amount: "1400", paymentDate: "2026-10-30", currency: "USD", voucherId: 16841, cashAccountId: 4134, postingStatus: "POSTED", receiptKind: "GUARANTEE_DEPOSIT" },
    ];
    const tsv = liveRentalLedgerHistoryTsv(rows, income, deposits);
    expect(tsv.split("\n").find((line) => line.startsWith("RENTAL INCOME + GUARANTEES HELD"))).toMatch(/410995\.00$/);
    expect(tsv.split("\n").find((line) => line.startsWith("LEDGER TOTAL LESS VOUCHER-BACKED HISTORY"))).toMatch(/0\.00$/);
    expect(tsv).not.toContain("GUARANTEE OVERLAP");
  });
});
