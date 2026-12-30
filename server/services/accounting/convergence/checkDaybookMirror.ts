import type Decimal from "decimal.js";
import type { AccountingConvergenceSnapshot, ConvergenceDiscrepancy } from "./convergenceReconciliationTypes";

/**
 * Compares a live voucher with its Factory Daybook mirror (`daybook` is null
 * when there is none): a required mirror must exist, any allowed one must carry
 * the voucher's amount, and no other voucher may have one.
 */
export function checkDaybookMirror(
  input: {
    row: Pick<AccountingConvergenceSnapshot, "expectsDaybook" | "allowsDaybook">;
    identity: string;
    voucher: Decimal;
    daybook: Decimal | null;
  },
  discrepancies: ConvergenceDiscrepancy[]
): void {
  const { row, identity, voucher, daybook } = input;
  const report = (code: string, expected: string, actual: string) =>
    discrepancies.push({ domain: "accounting", identity, code, expected, actual });

  if (daybook === null) {
    if (row.expectsDaybook) report("DAYBOOK_MISSING", voucher.toFixed(), "missing");
    return;
  }
  if (!row.expectsDaybook && !row.allowsDaybook) {
    report("DAYBOOK_UNEXPECTED", "missing", daybook.toFixed());
    return;
  }
  if (!voucher.eq(daybook)) report("DAYBOOK_AMOUNT_MISMATCH", voucher.toFixed(), daybook.toFixed());
}
