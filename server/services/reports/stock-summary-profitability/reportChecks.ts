import type Decimal from "decimal.js";
import type { StockReportCheck, StockReportCheckKey, StockReportStatus } from "@shared/stockSummaryProfitability";

/** Two amounts that must be equal to the cent. Nothing is rounded away: a cent apart is a discrepancy. */
export function compareAmounts(
  key: StockReportCheckKey,
  expected: Decimal,
  actual: Decimal,
  /** Rows or vouchers that differ. Opposite differences cancel in a total, so any is a discrepancy. */
  differing: number
): StockReportCheck {
  const difference = expected.minus(actual);
  return {
    key,
    status: difference.isZero() && differing === 0 ? "verified" : "discrepancy",
    expected: expected.toFixed(),
    actual: actual.toFixed(),
    difference: difference.toFixed(),
    count: differing,
  };
}

/** The same comparison where the sources round differently: only what rounding cannot explain is a discrepancy. */
export function compareRounded(key: StockReportCheckKey, expected: Decimal, actual: Decimal, beyondRounding: number) {
  const check = compareAmounts(key, expected, actual, beyondRounding);
  return { ...check, status: beyondRounding ? "discrepancy" : "verified" } satisfies StockReportCheck;
}

/** Evidence that must be there: any gap leaves the figures incomplete, not wrong. */
export function coverageCheck(key: StockReportCheckKey, missing: number, amount: Decimal | null = null) {
  return {
    key,
    status: missing === 0 ? "verified" : "incomplete",
    expected: null,
    actual: amount?.toFixed() ?? null,
    difference: null,
    count: missing,
  } satisfies StockReportCheck;
}

export function notApplicable(key: StockReportCheckKey): StockReportCheck {
  return { key, status: "not-applicable", expected: null, actual: null, difference: null, count: 0 };
}

/** A fact to know that is neither right nor wrong; it never changes the status of the report. */
export function information(key: StockReportCheckKey, count: number): StockReportCheck {
  return { ...notApplicable(key), status: "information", count };
}

/** A difference outweighs a gap: it is something to look into, not something still missing. */
export function overallStatus(statuses: readonly StockReportCheck["status"][]): StockReportStatus {
  if (statuses.includes("discrepancy")) return "discrepancy";
  if (statuses.includes("incomplete")) return "incomplete";
  return "verified";
}
