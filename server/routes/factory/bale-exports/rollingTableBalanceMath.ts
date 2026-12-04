import { BatchRateDecimal } from "./production-value-math";

export interface TableMovementDay {
  day: string;
  inKg: string;
  inValue: string;
  outKg: string;
}

export interface RunningTableBalance {
  weightKg: number;
  costPerKg: number | null;
  value: number;
}

/**
 * Operational estimate only. Each business day adds original material at its
 * recorded batch cost before deducting that day's eligible production at the
 * resulting blend. Do not use this result to value the ledger or posted bales.
 */
export function calculateRunningTableBalance(days: readonly TableMovementDay[]): RunningTableBalance | null {
  let weight = new BatchRateDecimal(0);
  let value = new BatchRateDecimal(0);
  let previousDay = "";
  for (const day of days) {
    if (day.day <= previousDay) return null;
    previousDay = day.day;
    const incoming = new BatchRateDecimal(day.inKg);
    const incomingValue = new BatchRateDecimal(day.inValue);
    const outgoing = new BatchRateDecimal(day.outKg);
    if (
      [incoming, incomingValue, outgoing].some((number) => !number.isFinite() || number.lt(0)) ||
      (incoming.isZero() && !incomingValue.isZero())
    )
      return null;
    const available = weight.plus(incoming);
    value = value.plus(incomingValue);
    if (outgoing.gt(available)) return null;
    weight = available.minus(outgoing);
    if (weight.isZero()) value = new BatchRateDecimal(0);
    else if (!outgoing.isZero()) value = value.times(weight).dividedBy(available);
  }

  return {
    weightKg: weight.toNumber(),
    costPerKg: weight.isZero() ? null : value.dividedBy(weight).toDecimalPlaces(10).toNumber(),
    value: value.toDecimalPlaces(2).toNumber(),
  };
}
