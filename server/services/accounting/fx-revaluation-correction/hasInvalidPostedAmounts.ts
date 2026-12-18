import Decimal from "decimal.js";

export function hasInvalidPostedAmounts(debit: Decimal, credit: Decimal, delta: Decimal) {
  return (
    !debit.isFinite() ||
    !credit.isFinite() ||
    debit.lt(0) ||
    credit.lt(0) ||
    (debit.gt(0) && credit.gt(0)) ||
    delta.isZero() ||
    !delta.eq(delta.toDecimalPlaces(2))
  );
}
