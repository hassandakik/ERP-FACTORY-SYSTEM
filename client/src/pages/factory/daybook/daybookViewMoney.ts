import Decimal from "decimal.js";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import type { UsdReportProjection } from "@/lib/usdReportProjection";
import { getCurrencyDisplayMetadata, normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";

export type DaybookMoney = {
  currencyCode: string;
  amountCurrency: string | number | null | undefined;
  amountUsd: string | number | null | undefined;
};

function finite(value: DaybookMoney["amountCurrency"]): number | null {
  if (value == null || (typeof value === "string" && !value.trim())) return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

/** Keep exact original local amounts when viewing that currency; only translate the USD accounting basis otherwise. */
export function daybookViewAmount(value: DaybookMoney, projection: UsdReportProjection): number | null {
  const source = normalizeAccountingCurrencyAlias(value.currencyCode);
  const amount = source === projection.currencyCode ? finite(value.amountCurrency) : projection.amount(value.amountUsd);
  if (amount == null || !Number.isFinite(amount)) return null;
  return new Decimal(amount)
    .toDecimalPlaces(getCurrencyDisplayMetadata(projection.currencyCode).fractionDigits, Decimal.ROUND_HALF_UP)
    .toNumber();
}

/** Sum individually displayed amounts; never combine unlike currencies or hide an incomplete total. */
export function sumDaybookViewAmounts(values: readonly DaybookMoney[], projection: UsdReportProjection): number | null {
  let total = new Decimal(0);
  for (const value of values) {
    const amount = daybookViewAmount(value, projection);
    if (amount === null) return null;
    total = total.plus(amount);
  }
  return total.toNumber();
}

export function formatDaybookViewAmount(amount: number | null, projection: UsdReportProjection): string {
  return formatMoneyDisplay(amount, { currency: projection.currencyCode });
}

export function formatDaybookOriginal(amount: number | string, currencyCode: string): string {
  return formatMoneyDisplay(amount, { currency: normalizeAccountingCurrencyAlias(currencyCode) });
}
