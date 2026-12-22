// Extracted from ./convergenceReconciliation.ts
import Decimal from "decimal.js";
import type { ConvergenceDiscrepancy } from "./convergenceReconciliationTypes";

export function checkSingleSidedLedger(
  ledgerDebit: Decimal,
  ledgerCredit: Decimal,
  identity: string,
  discrepancies: ConvergenceDiscrepancy[]
) {
  // Under perpetual inventory the voucher carries its inventory line too,
  // so both sides posted is valid when they are equal.
  const debitPosted = !ledgerDebit.isZero();
  const creditPosted = !ledgerCredit.isZero();
  const perpetualBalanced = debitPosted && creditPosted && ledgerDebit.eq(ledgerCredit);
  if (debitPosted === creditPosted && !perpetualBalanced) {
    discrepancies.push({
      domain: "accounting",
      identity,
      code: "SINGLE_SIDED_LEDGER_INVALID",
      expected: "exactly one posted ledger side, or both equal",
      actual: debitPosted ? "both sides posted and unequal" : "no side posted",
    });
  }
}
