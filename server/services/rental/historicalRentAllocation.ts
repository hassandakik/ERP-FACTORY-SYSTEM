import Decimal from "decimal.js";

export class HistoricalRentConversionConflict extends Error {
  readonly status = 409;
}

export function refuseHistoricalRentConversion(code: string): never {
  throw new HistoricalRentConversionConflict(code);
}

function monthIndex(period: string) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(period)) {
    return refuseHistoricalRentConversion("RENTAL_PERIOD_INVALID");
  }
  return Number(period.slice(0, 4)) * 12 + Number(period.slice(5)) - 1;
}

export function buildHistoricalRentAllocation(input: {
  bookUsd: string;
  historicalCfaPerUsd: string;
  monthlyCfa: string;
  settlementCfa: string;
  periods: readonly string[];
}) {
  const { periods } = input;
  const first = monthIndex(periods[0] ?? "");
  if (periods.length !== 3 || periods.some((period, i) => monthIndex(period) !== first + i)) {
    return refuseHistoricalRentConversion("RENTAL_PERIODS_NOT_CONTIGUOUS");
  }
  const usd = new Decimal(input.bookUsd);
  const cfa = new Decimal(input.monthlyCfa);
  const rate = new Decimal(input.historicalCfaPerUsd);
  if (!usd.isFinite() || !cfa.isFinite() || !rate.isFinite() || usd.lte(0) || cfa.lte(0) || rate.lte(0)) {
    return refuseHistoricalRentConversion("HISTORICAL_PAYMENT_VALUES_INVALID");
  }
  const settlement = new Decimal(input.settlementCfa);
  if (!settlement.isFinite() || !settlement.eq(cfa.mul(periods.length))) {
    return refuseHistoricalRentConversion("HISTORICAL_CFA_SETTLEMENT_NOT_FULL_OBLIGATION");
  }
  // The live vouchers were recorded to whole USD. The independently observed
  // CFA settlement, priced at the recorded rate, must reproduce that USD
  // total with half-up rounding. The residual is evidence, never a GL line.
  const roundingResidualCfa = usd.mul(rate).sub(settlement);
  if (
    !usd.isInteger() ||
    !settlement.div(rate).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).eq(usd) ||
    roundingResidualCfa.abs().gt(rate.div(2))
  ) {
    return refuseHistoricalRentConversion("HISTORICAL_FX_DOES_NOT_RECONCILE");
  }
  const regularBookUsd = usd.div(periods.length).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return {
    settlementCfa: settlement.toFixed(2),
    roundingResidualCfa: roundingResidualCfa.toFixed(12),
    months: periods.map((period, i) => ({
      year: Number(period.slice(0, 4)),
      month: Number(period.slice(5)),
      cfa: cfa.toFixed(2),
      bookUsd: (i === periods.length - 1 ? usd.sub(regularBookUsd.mul(i)) : regularBookUsd).toFixed(2),
    })),
  };
}
