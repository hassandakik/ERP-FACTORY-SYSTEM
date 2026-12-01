import Decimal from "decimal.js";
import type { NetProfitData } from "../NetProfitDetailsTypes";

const ExactDecimal = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

function finiteAmount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function difference(total: number | null, rows: readonly { value: number }[] | undefined): number | null {
  if (total === null || !Array.isArray(rows)) return null;
  let listed = new ExactDecimal(0);
  for (const row of rows) {
    const value = finiteAmount(row?.value);
    if (value === null) return null;
    listed = listed.plus(value);
  }
  return new ExactDecimal(total).minus(listed).toDecimalPlaces(2).toNumber();
}

function equityContribution(data: NetProfitData): number | null {
  if (!data.equity) return 0;
  if (data.equity.includedInNetPosition === false) return 0;
  if (data.equity.includedInNetPosition === true) return finiteAmount(data.equity.total);
  return null;
}

function formulaDifference(data: NetProfitData, equity: number | null): number | null {
  const assets = finiteAmount(data.forUsTotal);
  const liabilities = finiteAmount(data.onUsTotal);
  const reported = finiteAmount(data.netPosition);
  if (assets === null || liabilities === null || reported === null || equity === null) return null;
  const expected = new ExactDecimal(assets).minus(liabilities).plus(equity).toDecimalPlaces(2);
  return new ExactDecimal(reported).minus(expected).toDecimalPlaces(2).toNumber();
}

/** Explain the displayed projection, without treating it as a new source of ledger truth. */
export function buildNetPositionEvidence(data: NetProfitData) {
  const equity = equityContribution(data);
  const assets = finiteAmount(data.forUsTotal);
  const liabilities = finiteAmount(data.onUsTotal);
  return {
    reportLabel: data.netPositionLabel,
    assets,
    liabilities,
    equityContribution: equity,
    reportedNetPosition: finiteAmount(data.netPosition),
    formulaDifference: formulaDifference(data, equity),
    assetLineDifference: difference(assets, data.forUs?.accounts),
    liabilityLineDifference: difference(liabilities, data.onUs?.accounts),
    assetCategories: data.forUs?.breakdown ?? [],
    liabilityCategories: data.onUs?.breakdown ?? [],
    notInLedger: data.notInLedger ? { total: finiteAmount(data.notInLedger.total) } : null,
    provisionalCurrency: data.currency?.totalsProvisional ?? null,
  };
}
