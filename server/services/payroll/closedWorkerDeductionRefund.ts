import { toMoney, sumMoney } from "../../lib/money";
import { sourceRefuse } from "../accounting/managementSourceRevisions";

/** Review a refund of a deduction already applied by this exact run.
 * A subsequent revision may reduce an earlier refund but cannot invent a new deduction.
 * Original applied rows remain historical evidence and never become pending again.
 */
export function reviewWorkerDeductionRefund(
  original: string,
  before: string,
  after: string,
  rows: readonly { id: number; amount: string | null }[]
) {
  const amounts = [original, before, after, ...rows.map((r) => r.amount)];
  if (amounts.some((v) => v == null || !/^\d+(?:\.\d{1,2})?$/.test(v)))
    sourceRefuse("Exact USD deduction evidence is required.");
  if (
    !rows.length ||
    new Set(rows.map((r) => r.id)).size !== rows.length ||
    rows.some((r) => !Number.isSafeInteger(r.id) || r.id <= 0 || !toMoney(r.amount).gt(0)) ||
    !sumMoney(rows.map((r) => r.amount)).eq(original)
  )
    sourceRefuse("Run-linked applied deductions do not match the original withheld amount.");
  if (toMoney(before).gt(original) || toMoney(after).gt(original))
    sourceRefuse(
      "A historical refund cannot exceed the amount originally withheld; use a new deduction for additional amounts."
    );
  return { sourceIds: rows.map((r) => r.id), before: toMoney(before).toFixed(2), after: toMoney(after).toFixed(2) };
}
