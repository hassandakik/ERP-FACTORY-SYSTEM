import Decimal from "decimal.js";
import type { NetProfitData } from "../NetProfitDetailsTypes";

const ExactDecimal = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

function difference(total: number, rows: readonly { value: number }[]): number {
  const listed = rows.reduce((sum, row) => sum.plus(row.value), new ExactDecimal(0));
  return new ExactDecimal(total).minus(listed).toDecimalPlaces(2).toNumber();
}

function equityContribution(data: NetProfitData): number | null {
  if (!data.equity) return 0;
  if (data.equity.includedInNetPosition === false) return 0;
  if (data.equity.includedInNetPosition === true) return data.equity.total;
  return null;
}

/** Explain the exact displayed projection, without treating it as a new source of ledger truth. */
export function buildNetPositionEvidence(data: NetProfitData) {
  const equity = equityContribution(data);
  const expected =
    equity === null
      ? null
      : new ExactDecimal(data.forUsTotal).minus(data.onUsTotal).plus(equity).toDecimalPlaces(2).toNumber();
  return {
    reportLabel: data.netPositionLabel,
    assets: data.forUsTotal,
    liabilities: data.onUsTotal,
    equityContribution: equity,
    reportedNetPosition: data.netPosition,
    formulaDifference:
      expected === null
        ? null
        : new ExactDecimal(data.netPosition).minus(expected).toDecimalPlaces(2).toNumber(),
    assetLineDifference: difference(data.forUsTotal, data.forUs.accounts),
    liabilityLineDifference: difference(data.onUsTotal, data.onUs.accounts),
    assetCategories: data.forUs.breakdown,
    liabilityCategories: data.onUs.breakdown,
    notInLedger: data.notInLedger ? { total: data.notInLedger.total, lineCount: data.notInLedger.lines.length } : null,
    provisionalCurrency: data.currency?.totalsProvisional ?? null,
  };
}
