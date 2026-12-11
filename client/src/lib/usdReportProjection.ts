import { resolveUsdDisplayAmount, type CurrencyDisplayState } from "@/contexts/currencyDisplayFormatting";
import { formatMoneyDisplay, formatUsd } from "@/lib/moneyDisplay";
import { formatNumber } from "@/lib/format/numbers";
import { getCurrencyDisplayMetadata } from "@shared/currencyCatalog";
import type { RowsExportColumn } from "@/components/export/RowsExportMenu";

type Amount = number | string | null | undefined;

export interface UsdReportProjection {
  readonly currencyCode: string;
  readonly requestedCurrency?: string;
  amount(value: Amount): number | null;
}

function numeric(value: Amount): number | null {
  if (value == null || (typeof value === "string" && !value.trim())) return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

/** Display equivalents of USD accounting measures, with an honest USD fallback. */
export function createUsdReportProjection(state: CurrencyDisplayState): UsdReportProjection {
  const resolvedState = {
    ...state,
    selectedCurrency: state.selectedCurrency || "USD",
    exchangeRate:
      typeof state.exchangeRate === "number" && Number.isFinite(state.exchangeRate) && state.exchangeRate > 0
        ? state.exchangeRate
        : null,
  };
  const currencyCode = resolveUsdDisplayAmount(resolvedState, 0).currency;
  return {
    currencyCode,
    requestedCurrency: resolvedState.selectedCurrency,
    amount(value) {
      const usd = numeric(value);
      if (usd == null) return null;
      const projected = resolveUsdDisplayAmount(resolvedState, usd).amount;
      return Number.isFinite(projected) ? projected : null;
    },
  };
}

/** Monetary display uses native currency precision; explicit higher-precision
 * rates (per kg, unit rates) retain their requested precision. */
export function formatProjectedUsd(
  projection: UsdReportProjection,
  amount: Amount,
  minimumFractionDigits = 2,
  maximumFractionDigits = minimumFractionDigits
): string {
  if (projection.currencyCode === "USD") return formatUsd(amount, minimumFractionDigits, maximumFractionDigits);
  const value = projection.amount(amount);
  const nativePlaces = getCurrencyDisplayMetadata(projection.currencyCode).fractionDigits;
  const ratePrecision = maximumFractionDigits > 2;
  return formatMoneyDisplay(value, {
    currency: projection.currencyCode,
    minimumFractionDigits: ratePrecision ? Math.max(nativePlaces, minimumFractionDigits) : nativePlaces,
    maximumFractionDigits: ratePrecision ? Math.max(nativePlaces, maximumFractionDigits) : nativePlaces,
  });
}

/** Existing compact USD totals show whole dollars or two digits for fractional dollars.
 * Explicit unit-rate precision and translated native-currency precision are unchanged. */
export function formatCompactProjectedUsd(
  projection: UsdReportProjection,
  amount: Amount,
  minimumFractionDigits?: number,
  maximumFractionDigits = minimumFractionDigits
): string {
  if (minimumFractionDigits !== undefined) {
    return formatProjectedUsd(projection, amount, minimumFractionDigits, maximumFractionDigits);
  }
  if (projection.currencyCode !== "USD") return formatProjectedUsd(projection, amount);
  const usd = numeric(amount);
  if (usd === null) return "—";
  const rounded = Math.round(usd * 100) / 100;
  return formatProjectedUsd(projection, rounded, Number.isInteger(rounded) ? 0 : 2);
}

/** Retain legacy numeric-only USD columns, but show the currency on a local
 * translation or when an unresolved local quote falls back to USD. */
export function formatProjectedUsdNumber(
  projection: UsdReportProjection,
  amount: Amount,
  minimumFractionDigits = 2,
  maximumFractionDigits = minimumFractionDigits,
  useGrouping = true
): string {
  if (projection.currencyCode !== "USD" || (projection.requestedCurrency ?? "USD") !== "USD") {
    return formatProjectedUsd(projection, amount, minimumFractionDigits, maximumFractionDigits);
  }
  return formatNumber(amount, { minimumFractionDigits, maximumFractionDigits, useGrouping, placeholder: "—" });
}

export function formatSignedProjectedUsd(projection: UsdReportProjection, amount: number): string {
  if (!Number.isFinite(amount)) return "—";
  return (amount < 0 ? "-" : "+") + formatProjectedUsd(projection, Math.abs(amount));
}

/** Opt-in for explicitly USD-denominated money columns only. Counts, identifiers,
 * percentages, original-currency fields and permission-filtered columns are unchanged. */
export function projectUsdMoneyColumns<Row>(
  columns: readonly RowsExportColumn<Row>[],
  projection: UsdReportProjection
): RowsExportColumn<Row>[] {
  return columns.map((column) => {
    if (
      (column.type !== "money" && column.type !== "unit-price") ||
      column.currency ||
      column.numberFormatOptions?.currencyCode !== "USD"
    )
      return column;
    return {
      ...column,
      header: column.header.replace(/\(USD\)/g, "(" + projection.currencyCode + ")"),
      value(row) {
        const value = column.value(row);
        return typeof value === "number" || typeof value === "string" ? projection.amount(value) : null;
      },
      numberFormatOptions: { ...column.numberFormatOptions, currencyCode: projection.currencyCode },
    };
  });
}
