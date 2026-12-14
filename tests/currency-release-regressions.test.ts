import { describe, expect, it } from "vitest";
import { draftCurrencyMetadata, projectDraftPrice } from "../shared/posDraftCurrency";
import { resolvePostedZmwUnitPrices, resolveZmwUnitPrice } from "../shared/posZmwMoney";
import { resolvePostedCfaUnitPrices } from "../shared/posCfaMoney";
import { normalizeOpeningBalanceCurrency } from "../server/services/accounting/openingBalanceCurrency";
import { projectExportCurrencyRow, summarizeExportCurrencyRows } from "../server/services/accounting/exportCurrency";
import {
  payrollPaymentLines,
  payrollPaymentMeta,
  payrollPaymentRate,
} from "../server/services/payroll/payrollPaymentCurrency";

describe("currency release: unposted POS draft evidence", () => {
  it("rejects an unsupported denomination instead of inventing one", () => {
    expect(draftCurrencyMetadata("ZZZ", 20)).toBeNull();
    expect(draftCurrencyMetadata(123, 20)).toBeNull();
    expect(draftCurrencyMetadata(null, 20)).toBeNull();
    expect(() => projectDraftPrice(100, "ZZZ", "USD", 20)).toThrow("Unsupported draft currency.");
    expect(() => projectDraftPrice(100, "USD", "ZZZ", 20)).toThrow("Unsupported draft currency.");
  });

  it("refuses invalid quotes and invalid unit prices before restoring a draft", () => {
    for (const rate of ["not-a-rate", "Infinity", "10000000000", "0.00000000001", -1]) {
      expect(draftCurrencyMetadata("ZMW", rate)).toBeNull();
    }
    expect(() => projectDraftPrice(-1, "USD", "USD", null)).toThrow("Invalid draft price.");
    expect(() => projectDraftPrice("Infinity", "USD", "USD", null)).toThrow("Invalid draft price.");
    expect(projectDraftPrice(0, "USD", "USD", null)).toEqual({ rate: 0, rateUSD: 0 });
  });
});

describe("currency release: posted price reconstruction", () => {
  it("keeps the original native price and falls back to the stored selling price for older sales", () => {
    expect(resolvePostedZmwUnitPrices([{ quantity: 1, sellingPrice: "96.15" }], 20.8, "2000")[0].toFixed(2)).toBe(
      "2000.00"
    );
    expect(resolvePostedZmwUnitPrices([{ quantity: 1, rate: "96.15" }], 20.8, "1900")[0].toFixed(2)).toBe("1999.92");
    expect(resolvePostedZmwUnitPrices([{ quantity: 1, rate: "0.01" }], 20, "1")[0].toFixed(2)).toBe("0.20");
    expect(resolvePostedZmwUnitPrices([{ quantity: 1, rate: "2.34" }], 2, "5")[0].toFixed(2)).toBe("4.68");
    expect(() => resolveZmwUnitPrice({ quantity: 1, rate: null }, 20, true)).toThrow();
  });

  it("uses supplied CFA prices even when a legacy whole-franc reading would differ", () => {
    const prices = resolvePostedCfaUnitPrices(
      [{ quantity: 1, rate: "66.12", originalCurrencyRate: "40001.25" }],
      605,
      "40001.25"
    );
    expect(prices?.map((price) => price.toFixed(2))).toEqual(["40001.25"]);
  });
});

describe("currency release: historical opening balances", () => {
  const input = {
    openingBalance: "2150",
    openingBalanceCurrency: "ZMW",
    openingBalanceHistoricalRate: "21.5",
  };

  it("keeps the entered native magnitude and verifies the explicitly supplied USD book value", () => {
    expect(normalizeOpeningBalanceCurrency({ ...input, openingBalanceBaseAmount: "100" })).toEqual({
      openingBalanceNativeAmount: "2150.000000",
      openingBalanceCurrency: "ZMW",
      openingBalanceHistoricalRate: "21.5000000000",
      openingBalanceBaseAmount: "100.000000",
    });
    expect(normalizeOpeningBalanceCurrency({ ...input, openingBalanceBaseAmount: "" }).openingBalanceBaseAmount).toBe(
      "100.000000"
    );
  });

  it("rejects a mismatched, negative or non-finite supplied base amount", () => {
    expect(() => normalizeOpeningBalanceCurrency({ ...input, openingBalanceBaseAmount: "101" })).toThrow(
      "Opening-balance base amount does not match"
    );
    for (const openingBalanceBaseAmount of ["-100", "Infinity", "NaN"]) {
      expect(() => normalizeOpeningBalanceCurrency({ ...input, openingBalanceBaseAmount })).toThrow(
        "Opening-balance base amount must be a finite non-negative amount."
      );
    }
  });

  it("retains the legacy zero-opening and default USD paths", () => {
    expect(normalizeOpeningBalanceCurrency({ openingBalance: null, openingBalanceCurrency: null })).toEqual({
      openingBalanceNativeAmount: "0.000000",
      openingBalanceCurrency: null,
      openingBalanceHistoricalRate: null,
      openingBalanceBaseAmount: "0.000000",
    });
    expect(normalizeOpeningBalanceCurrency({ openingBalance: 15, openingBalanceCurrency: "USD" })).toEqual({
      openingBalanceNativeAmount: "15.000000",
      openingBalanceCurrency: "USD",
      openingBalanceHistoricalRate: "1.0000000000",
      openingBalanceBaseAmount: "15.000000",
    });
  });
});

describe("currency release: historical accounting export", () => {
  it("keeps sparse native and base columns distinct", () => {
    expect(projectExportCurrencyRow({ currency: "USD", debitAmount: 25 })).toEqual({
      transactionCurrency: "USD",
      nativeDebit: "25",
      nativeCredit: "0",
      historicalBaseDebit: "25",
      historicalBaseCredit: "0",
      historicalExchangeRate: null,
      rateConvention: null,
      status: "LEGACY_BASE",
    });
    expect(projectExportCurrencyRow({ transactionCurrency: "CFA", baseCreditAmount: "10" })).toMatchObject({
      nativeDebit: "0",
      nativeCredit: "0",
      historicalBaseDebit: "0",
      historicalBaseCredit: "10",
      status: "HISTORICAL_BASE",
    });
  });

  it("does not manufacture totals from malformed rows or non-finite amounts", () => {
    const summary = summarizeExportCurrencyRows([
      null,
      42,
      { transactionCurrency: "USD", transactionDebitAmount: "Infinity", baseDebitAmount: "NaN" },
      { transactionCurrency: "ZMW", transactionDebitAmount: "2150", baseDebitAmount: "100" },
    ]);
    expect(summary.nativeDebitByCurrency).toEqual({ ZMW: "2150.000000" });
    expect(summary.historicalBaseDebitTotal).toBe("100.000000");
    expect(summary.historicalBaseCreditTotal).toBe("0.000000");
    expect(summary.totalsProvisional).toBe(false);
  });
});

describe("currency release: payroll payment safeguards", () => {
  const funding = { ledgerAccountId: 2, credit: "100" };

  it("leaves USD and CFA payroll rate handling unchanged", async () => {
    expect(await payrollPaymentRate(1, "2026-12-01", "USD")).toBeNull();
    expect(await payrollPaymentRate(1, "2026-12-01", "CFA", "600")).toBeNull();
    expect(payrollPaymentMeta(null)).toEqual({});
    expect(payrollPaymentMeta("21.5")).toEqual({ currency: "ZMW", exchangeRate: "21.5" });
  });

  it("rejects a native withdrawal below one USD cent", () => {
    expect(() => payrollPaymentLines([{ employeeId: 1, debit: "0.01" }, funding], "21.5", "native")).toThrow(
      "Payroll payment is below the minimum USD posting amount."
    );
  });

  it("rejects USD salary settlement when native rounding cannot preserve the selected cents", () => {
    expect(() => payrollPaymentLines([{ employeeId: 1, debit: "1.02" }, funding], "0.3", "usd")).toThrow(
      "The native payment cannot settle the selected USD salary at cent precision."
    );
  });

  it("requires exactly one funding credit and at least one positive debit", () => {
    expect(() => payrollPaymentLines([funding], "21.5", "native")).toThrow(
      "A payroll payment requires positive debits and one funding credit."
    );
    expect(() => payrollPaymentLines([{ employeeId: 1, debit: "100" }], "21.5", "native")).toThrow(
      "A payroll payment requires positive debits and one funding credit."
    );
    expect(() =>
      payrollPaymentLines(
        [{ employeeId: 1, debit: "100" }, funding, { ledgerAccountId: 3, credit: "1" }],
        "21.5",
        "native"
      )
    ).toThrow("A payroll payment requires positive debits and one funding credit.");
  });
});
