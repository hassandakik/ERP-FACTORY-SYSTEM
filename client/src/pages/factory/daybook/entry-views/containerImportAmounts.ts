import { normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";
import type { ApiValue, ContainerImportDetail } from "./types";

function finite(value: ApiValue): number | null {
  if (value == null || String(value).trim() === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function allChargesMatch(c: ContainerImportDetail, currencyCode: string): boolean {
  const freightCode = normalizeAccountingCurrencyAlias(c.freightCurrencyCode || currencyCode);
  const commissionCode = normalizeAccountingCurrencyAlias(c.commissionCurrencyCode || currencyCode);
  return (
    ((finite(c.freight) ?? 0) === 0 || freightCode === currencyCode) &&
    ((finite(c.commissionAmount) ?? 0) === 0 || commissionCode === currencyCode)
  );
}

function historicalBase(c: ContainerImportDetail, currencyCode: string, native: number | null): number | null {
  if (native === null || !allChargesMatch(c, currencyCode)) return null;
  if (currencyCode === "USD") return native;
  const rate = finite(c.fxRateToUsd);
  return rate !== null && rate > 0 && c.fxRateConfirmed === true ? native * rate : null;
}

/** Read-only historical evidence. Do not mix denominations or substitute 1 for a missing FX rate. */
export function resolveContainerImportTotals(c: ContainerImportDetail) {
  const currencyCode = normalizeAccountingCurrencyAlias(c.currencyCode || "USD");
  const kg = finite(c.totalKg);
  const price = finite(c.ratePerKg);
  const subtotal =
    kg !== null && price !== null && allChargesMatch(c, currencyCode)
      ? kg * price + (finite(c.freight) ?? 0) + (finite(c.commissionAmount) ?? 0)
      : null;
  const native = finite(c.finalPayableAmount) ?? subtotal;
  return {
    currencyCode,
    native,
    bookedUsd: finite(c.finalPayableAmountUsd) ?? historicalBase(c, currencyCode, native),
  };
}
