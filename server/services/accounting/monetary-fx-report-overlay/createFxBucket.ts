import Decimal from "decimal.js";
import type { MonetaryFxValuationResult } from "../monetary-fx/monetaryFxValuationService";
import { money } from "./monetaryFxReportOverlayHelpers";
import { fxLabel } from "./monetaryReportMatching";

type FxBucket = ReturnType<typeof createFxBucket>;
export type FxAccountRows = { gain: FxBucket; loss: FxBucket };

export function createFxBucket() {
  return {
    total: new Decimal(0),
    breakdown: [] as Array<{
      label: string;
      native: string;
      usd: number;
      sourceKey?: string;
      bookUsd?: number;
      currentUsd?: number;
    }>,
  };
}

/**
 * Remaining FX is only the translation difference after posted-book reconciliation, never the
 * six-decimal-vs-two-decimal book variance.
 */
export function addFxDifference({
  accountName,
  translated,
  displayedBook,
  fxAccountRows,
  val,
}: {
  accountName: string;
  translated: Decimal;
  displayedBook: Decimal;
  fxAccountRows: FxAccountRows;
  val: MonetaryFxValuationResult["accounts"][number];
}) {
  const visibleDifference = money(translated.minus(displayedBook));
  if (Math.abs(visibleDifference) < 0.005) return;
  const bucket = visibleDifference > 0 ? fxAccountRows.gain : fxAccountRows.loss;
  bucket.total = bucket.total.plus(Math.abs(visibleDifference));
  const native = Object.entries(val.nativeBalancesByCurrency)
    .filter(([currency, amount]) => currency !== "USD" && !new Decimal(amount).isZero())
    .map(([currency, amount]) => `${amount} ${currency}`)
    .join(", ");
  bucket.breakdown.push({
    label: `${fxLabel(val.accountKind, val.category)}: ${accountName}`,
    native,
    usd: Math.abs(visibleDifference),
    bookUsd: money(displayedBook),
    currentUsd: money(translated),
    sourceKey: val.accountKey,
  });
}
