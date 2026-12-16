import { defined } from "@shared/defined";
import Decimal from "decimal.js";
import { isPosLocalCurrency, resolveSaleDisplayAmount, type SaleDisplayCurrency } from "@/lib/postedSalesDisplay";
import type { LocationSales } from "./types";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";

type LocalCurrency = "ZMW" | "CFA";

function hasCompleteUsdEvidence(rows: readonly LocationSales[], target: LocalCurrency): boolean {
  return rows.length > 0 && rows.every((row) => row.usdSales?.[target] != null);
}

function reconcileCoveredUsd(row: LocationSales, target: LocalCurrency): boolean {
  const coveredUsd = Object.entries(defined(row.usdSales?.[target], "USD sales evidence")).reduce(
    (sum, [amount, count]) => sum.plus(new Decimal(amount).times(count)),
    new Decimal(row.nativeSales?.[target]?.usdCovered ?? 0)
  );
  // The independently read rollup and its evidence must reconcile to the cent.
  return coveredUsd.toDecimalPlaces(2).eq(new Decimal(row.totalSales).toDecimalPlaces(2));
}

function addUncoveredSales(
  row: LocationSales,
  currency: SaleDisplayCurrency,
  target: LocalCurrency,
  total: Decimal
): Decimal | null {
  const places = target === "CFA" ? 0 : 2;
  const local = row.nativeSales?.[target];
  let amountTotal = local ? total.plus(local.amount) : total;
  for (const [amount, count] of Object.entries(defined(row.usdSales?.[target], "USD sales evidence"))) {
    const projected = resolveSaleDisplayAmount({ currency: "USD", totalAmount: amount }, currency);
    if (projected == null) return null;
    amountTotal = amountTotal.plus(new Decimal(projected).toDecimalPlaces(places, Decimal.ROUND_HALF_UP).times(count));
  }
  return amountTotal;
}

function formatReconciledLocationTotal(
  rows: readonly LocationSales[],
  currency: SaleDisplayCurrency,
  target: LocalCurrency,
  base: Decimal
): string {
  let total = new Decimal(0);
  for (const row of rows) {
    if (!reconcileCoveredUsd(row, target)) return "—";
    const amount = addUncoveredSales(row, currency, target, total);
    if (amount === null) {
      return rows.some((r) => r.nativeSales?.[target]) ? "—" : currency.formatAmount(base.toNumber());
    }
    total = amount;
  }
  return formatMoneyDisplay(total.toFixed(target === "CFA" ? 0 : 2), { currency: target });
}

/** Keep the existing USD sales measure. Replace only the USD portion already
 * represented by a verified native amount when the user selects ZMW/CFA. */
export function formatLocationSalesTotal(rows: readonly LocationSales[], currency: SaleDisplayCurrency): string {
  const base = rows.reduce((sum, row) => sum.plus(row.totalSales), new Decimal(0));
  if (!isPosLocalCurrency(currency.selectedCurrency)) return currency.formatAmount(base.toNumber());
  const target = currency.selectedCurrency;
  if (rows.some((row) => (row.unresolvedLocalSales?.[target] ?? 0) > 0)) return "—";
  if (hasCompleteUsdEvidence(rows, target)) return formatReconciledLocationTotal(rows, currency, target, base);
  // Older cached responses lack transaction-level rounding evidence.
  if (!rows.some((row) => row.nativeSales?.[target])) return currency.formatAmount(base.toNumber());
  return formatLegacyLocationTotal(rows, currency, target);
}

function legacyLocationAmount(
  row: LocationSales,
  currency: SaleDisplayCurrency,
  target: "ZMW" | "CFA"
): Decimal | null {
  const local = row.nativeSales?.[target];
  const places = target === "CFA" ? 0 : 2;
  const residual = new Decimal(row.totalSales).minus(local?.usdCovered ?? 0);
  const native = new Decimal(local?.amount ?? 0).toDecimalPlaces(places, Decimal.ROUND_HALF_UP);
  if (!native.isFinite()) return null;
  if (local && residual.isZero()) return native;
  const projected = resolveSaleDisplayAmount({ currency: "USD", totalAmount: residual.toString() }, currency);
  return projected === null ? null : native.plus(new Decimal(projected).toDecimalPlaces(places, Decimal.ROUND_HALF_UP));
}

/** Cached rollups contain a signed native net, not an individual voucher's debit magnitude.
 * USD and local net signs can legitimately differ when sales and returns used different locked rates. */
function formatLegacyLocationTotal(
  rows: readonly LocationSales[],
  currency: SaleDisplayCurrency,
  target: "ZMW" | "CFA"
): string {
  let total = new Decimal(0);
  for (const row of rows) {
    const amount = legacyLocationAmount(row, currency, target);
    if (amount === null) return "—";
    total = total.plus(amount);
  }
  return formatMoneyDisplay(total.toFixed(target === "CFA" ? 0 : 2), { currency: target });
}
