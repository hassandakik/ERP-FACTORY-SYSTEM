import { describe, expect, it } from "vitest";
import { createUsdReportProjection } from "@/lib/usdReportProjection";
import { sumDaybookViewAmounts } from "./daybookViewMoney";
import { formatVoucherSide, voucherSideMoney } from "./voucherViewMoney";
import { getVoucherViewingAmounts } from "./voucherViewingAmounts";

const kwacha = createUsdReportProjection({
  baseCurrency: "USD",
  displayCurrency: "ZMW",
  selectedCurrency: "ZMW",
  exchangeRate: 21.9,
});
const usd = createUsdReportProjection({
  baseCurrency: "USD",
  displayCurrency: "ZMW",
  selectedCurrency: "USD",
  exchangeRate: 21.9,
});
const cfa = createUsdReportProjection({
  baseCurrency: "CFA",
  displayCurrency: "USD",
  selectedCurrency: "CFA",
  exchangeRate: 600,
});

describe("Factory voucher viewing currency", () => {
  it("uses booked native Kwacha rather than relabeling or reconverting USD", () => {
    const side = voucherSideMoney(
      {
        id: 1,
        debitAmount: "96.15",
        transactionCurrency: "ZMW",
        transactionDebitAmount: "2000",
        baseDebitAmount: "96.15",
      },
      "debit",
      "ZMW"
    );
    expect(formatVoucherSide(side, kwacha)).toBe("K2,000.00");
    expect(formatVoucherSide(side, usd)).toBe("$96.15 (K2,000.00)");
    expect(sumDaybookViewAmounts([side], kwacha)).toBe(2000);
  });

  it("uses booked native CFA even when the current rate differs", () => {
    const side = voucherSideMoney(
      {
        id: 2,
        creditAmount: "66.12",
        transactionCurrency: "CFA",
        transactionCreditAmount: "40000",
        baseCreditAmount: "66.12",
      },
      "credit",
      "CFA"
    );
    expect(formatVoucherSide(side, cfa)).toBe("CFA 40,000");
    expect(formatVoucherSide(side, usd)).toBe("$66.12 (CFA 40,000)");
  });

  it("reconciles the displayed voucher footer to posted local lines after toggling", () => {
    const rows = [
      {
        id: 1,
        debitAmount: "96.15",
        transactionCurrency: "ZMW",
        transactionDebitAmount: "2000",
        baseDebitAmount: "96.15",
      },
      {
        id: 2,
        creditAmount: "96.15",
        transactionCurrency: "ZMW",
        transactionCreditAmount: "2000",
        baseCreditAmount: "96.15",
      },
    ];
    expect(getVoucherViewingAmounts(rows, "ZMW", "Payment", kwacha).totalAmount).toBe(2000);
    expect(getVoucherViewingAmounts(rows, "ZMW", "Receipt", usd).totalAmount).toBe(96.15);
    expect(getVoucherViewingAmounts(rows, "ZMW", "Journal", kwacha).totalDebit).toBe(2000);
    expect(getVoucherViewingAmounts(rows, "ZMW", "Journal", kwacha).totalCredit).toBe(2000);
  });

  it("does not expose redacted entries or fabricate missing historical base amounts", () => {
    const redacted = voucherSideMoney(
      { id: 3, debitAmount: "0", transactionCurrency: "ZMW", transactionDebitAmount: "1000", baseDebitAmount: "50" },
      "debit",
      "ZMW"
    );
    expect(sumDaybookViewAmounts([redacted], kwacha)).toBe(0);
    const legacy = voucherSideMoney({ id: 4, debitAmount: "2000" }, "debit", "ZMW");
    expect(formatVoucherSide(legacy, usd)).toBe("K2,000.00");
    expect(sumDaybookViewAmounts([legacy], usd)).toBeNull();
  });
});
