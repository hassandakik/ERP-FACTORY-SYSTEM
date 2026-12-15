import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../../lib/money";

/** Spreads by share; the last account takes the rounding remainder. */
export function spreadByShare(
  expensed: { ledger_account_id: number; amount: string }[],
  rest: Decimal,
  total: Decimal,
  add: (accountId: number, amount: Decimal) => void
): void {
  let allocated: Decimal = new MoneyDecimal(0);
  expensed.forEach((row, index) => {
    const share =
      index === expensed.length - 1
        ? rest.minus(allocated)
        : rest.times(toMoney(row.amount)).dividedBy(total).toDecimalPlaces(2);
    allocated = allocated.plus(share);
    add(row.ledger_account_id, share);
  });
}
