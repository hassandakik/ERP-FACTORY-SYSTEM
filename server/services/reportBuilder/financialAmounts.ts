import Decimal from "decimal.js";
import { FINANCIAL_METRICS, type FinancialMetric, type FinancialValues } from "@shared/reportBuilder/financialAnalysis";
import type { ReportSourceRow } from "@shared/reportBuilder/dataSources";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";

const Exact = Decimal.clone({ precision: 100 });
export type Amounts = Record<FinancialMetric, Decimal>;
const fail = (): never => {
  throw new WorksheetLayoutError("FINANCIAL_DATA", "Invalid or inconsistent posted account balance");
};
function amount(raw: unknown): Decimal {
  if (typeof raw !== "string" || !/^-?\d+(\.\d{1,2})?$/.test(raw) || raw.length > 60) return fail();
  return new Exact(raw);
}
export function accountAmounts(row: ReportSourceRow, sign: "debit-positive" | "credit-positive"): Amounts {
  const opening = amount(row.opening);
  const debit = amount(row.periodDebit);
  const credit = amount(row.periodCredit);
  const closing = amount(row.closing);
  // Ledger engine returns independently rounded cents. Never silently adjust.
  if (debit.lt(0) || credit.lt(0) || !opening.plus(debit).minus(credit).eq(closing)) return fail();
  const factor = sign === "credit-positive" ? -1 : 1;
  return {
    opening: opening.times(factor),
    debit,
    credit,
    movement: debit.minus(credit).times(factor),
    closing: closing.times(factor),
    debitBalance: Exact.max(closing, 0),
    creditBalance: Exact.max(closing.neg(), 0),
  };
}
export function combineAmounts(values: readonly Amounts[]): Amounts {
  const totals = Object.fromEntries(FINANCIAL_METRICS.map((metric) => [metric, new Exact(0)])) as Amounts;
  for (const row of values) for (const metric of FINANCIAL_METRICS) totals[metric] = totals[metric].plus(row[metric]);
  return totals;
}
export function formatAmounts(values: Amounts): FinancialValues {
  return Object.fromEntries(
    FINANCIAL_METRICS.map((metric) => [metric, values[metric].toFixed(2)])
  ) as unknown as FinancialValues;
}
