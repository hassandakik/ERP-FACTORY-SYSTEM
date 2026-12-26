import Decimal from "decimal.js";

const ZERO = new Decimal(0);
const VALUE_DP = 2;

/** The value and rate of a row that takes back units a sale issued. */
export function restoredInventoryCost(
  params: { value?: Decimal; exact?: boolean },
  storedTotal: Decimal,
  amounts: { currentQty: Decimal; currentRate: Decimal; currentValue: Decimal; restoreQty: Decimal; newQty: Decimal }
) {
  const { currentRate, newQty } = amounts;
  let newValue = ZERO;
  let newRate = currentRate;

  if (params.value !== undefined && params.exact !== false) {
    // Wave 11: the stock comes back with exactly the value the sale relieved,
    // whatever the row's state (a short row's negative value moves up by it,
    // as the negative-stock policy carries it), because the sale's COGS
    // journal leaves the ledger with exactly that value.
    const storedValue = storedTotal.toDecimalPlaces(VALUE_DP);
    newValue = storedValue.plus(Decimal.max(params.value, ZERO)).toDecimalPlaces(VALUE_DP);
    if (newQty.gt(ZERO) && newValue.gt(ZERO)) newRate = newValue.dividedBy(newQty);
    else if (newQty.isNegative() && newValue.isNegative()) newRate = newValue.dividedBy(newQty);
  } else if (newQty.gt(ZERO)) {
    newValue = legacyRestoredValue(params, amounts);
    newValue = newValue.toDecimalPlaces(VALUE_DP);
    newRate = newValue.dividedBy(newQty);
  }
  return { newValue, newRate };
}

function legacyRestoredValue(
  params: Parameters<typeof restoredInventoryCost>[0],
  amounts: Parameters<typeof restoredInventoryCost>[2]
) {
  const { currentQty, currentRate, currentValue, restoreQty, newQty } = amounts;
  let newValue: Decimal;
  if (params.value !== undefined) {
    // A legacy estimate (no value_moved): value only what the row can hold.
    const value = Decimal.max(params.value, ZERO);
    newValue = currentQty.gt(ZERO)
      ? currentValue.plus(value)
      : newQty.times(restoreQty.gt(ZERO) ? value.dividedBy(restoreQty) : currentRate);
  } else if (currentQty.gt(ZERO)) {
    // Add back at the current stored cost. Re-issuing the same quantity then
    // subtracts the same amount, so an unchanged edit is valuation-neutral.
    newValue = currentValue.plus(restoreQty.times(currentRate));
  } else {
    // Negative/zero stock carries no asset value. If the reversal crosses
    // positive, value only the newly positive quantity at cost-memory rate.
    newValue = newQty.times(currentRate);
  }
  return newValue;
}
