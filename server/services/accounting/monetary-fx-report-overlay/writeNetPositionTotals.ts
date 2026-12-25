import Decimal from "decimal.js";
import type { FxAccountRows } from "./createFxBucket";
import {
  adjustBreakdown,
  money,
  netPositionLabelFor,
  type MonetaryNetPositionPayload,
  type MonetaryNetPositionSide,
  type PositionSide,
} from "./monetaryFxReportOverlayHelpers";

type Sides = Record<PositionSide, MonetaryNetPositionSide>;
type SideTotals = Record<PositionSide, Decimal>;

/** One unrealized gain row on what we have and one loss row on what we owe, added to a row already there. */
export function addFxAccountRows(
  fxAccountRows: FxAccountRows,
  sides: Sides,
  totals: SideTotals,
  moveBreakdown: (side: PositionSide, category: string | undefined, delta: Decimal) => void
) {
  for (const [side, bucket, code, name, category] of [
    ["forUs", fxAccountRows.gain, "FX_UNREALIZED_GAIN", "Unrealized FX Gains", "Exchange Rate Gains"],
    ["onUs", fxAccountRows.loss, "FX_UNREALIZED_LOSS", "Unrealized FX Losses", "Exchange Rate Losses"],
  ] as const) {
    const amount = money(bucket.total);
    if (amount < 0.005) continue;
    const existing = sides[side].accounts.find((row) => row.code === code);
    if (existing) {
      existing.value = money(new Decimal(existing.value).plus(amount));
      const previous = Array.isArray(existing.breakdown)
        ? (existing.breakdown as Array<{ label: string; native: string; usd: number }>)
        : [];
      existing.breakdown = [...previous, ...bucket.breakdown];
    } else {
      sides[side].accounts.push({ name, code, category, value: amount, breakdown: bucket.breakdown });
    }
    totals[side] = totals[side].plus(amount);
    moveBreakdown(side, category, new Decimal(amount));
  }
}

export function writeSideTotals(
  sides: Sides,
  totals: SideTotals,
  breakdownDeltas: Record<PositionSide, Map<string, Decimal>>
) {
  for (const side of ["forUs", "onUs"] as const) {
    const entry = sides[side];
    entry.total = money(totals[side]);
    entry.accounts = entry.accounts.filter((row) => Math.abs(row.value) >= 0.005).sort((a, b) => b.value - a.value);
    entry.breakdown = adjustBreakdown(entry.breakdown, breakdownDeltas[side]);
  }
}

export function writeNetPositionTotals(payload: MonetaryNetPositionPayload, sides: Sides, totals: SideTotals) {
  payload.forUsTotal = sides.forUs.total;
  payload.onUsTotal = sides.onUs.total;
  // Supplier-partner reports include equity in the net position; the
  // translation must not erase that contribution.
  const equityContribution =
    payload.equity?.includedInNetPosition === true ? new Decimal(payload.equity.total ?? 0) : new Decimal(0);
  const netPosition = money(totals.forUs.minus(totals.onUs).plus(equityContribution));
  payload.netPosition = netPosition;
  payload.netWorth = netPosition;
  payload.netPositionLabel = netPositionLabelFor(payload.netPositionLabel, netPosition);
  if (!payload.netPositionBreakdown) return;
  for (const [side, breakdownKey] of [
    ["forUs", "assets"],
    ["onUs", "liabilities"],
  ] as const) {
    const breakdown = payload.netPositionBreakdown[breakdownKey];
    if (breakdown && typeof breakdown === "object" && !Array.isArray(breakdown)) {
      Object.assign(breakdown, { total: sides[side].total, breakdown: sides[side].breakdown });
    }
  }
  payload.netPositionBreakdown.netPosition = payload.netPosition;
}
