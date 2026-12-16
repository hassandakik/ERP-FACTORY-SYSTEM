import Decimal from "decimal.js";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";

export interface PostedSaleDisplay {
  currency?: string | null;
  exchangeRate?: string | number | null;
  totalAmount?: string | number | null;
  /** The POS read model uses this historical field name for both ZMW and CFA. */
  nativeZmwTotal?: string | number | null;
  entries?: ReadonlyArray<{
    transactionCurrency?: string | null;
    transactionDebitAmount?: string | number | null;
  }>;
}

export interface SaleDisplayCurrency {
  selectedCurrency: string;
  exchangeRate?: number | null;
  convertToDisplay: (usd: number) => number;
  formatAmount: (usd: number) => string;
}

function finite(value: string | number | null | undefined): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function isPosLocalCurrency(currency: string): currency is "ZMW" | "CFA" {
  return currency === "ZMW" || currency === "CFA";
}

export function recordedNativeSaleAmount(sale: PostedSaleDisplay): number | null {
  if (!isPosLocalCurrency(sale.currency ?? "")) return null;
  const entry = sale.entries?.find(
    (e) => e.transactionCurrency === sale.currency && Number(e.transactionDebitAmount) > 0
  );
  const native = finite(sale.nativeZmwTotal ?? entry?.transactionDebitAmount);
  if (native === null) return null;
  // Native debit entries are unsigned; preserve the signed voucher total.
  const usd = finite(sale.totalAmount);
  return usd === null || usd === 0 ? native : Math.sign(usd) * Math.abs(native);
}

export function lockedSaleRate(sale: PostedSaleDisplay): number | null {
  const rate = finite(sale.exchangeRate);
  return rate != null && rate > 0 ? rate : null;
}

const base = (sale: PostedSaleDisplay) => finite(sale.totalAmount) ?? 0;

function resolveOriginalLocalSale(sale: PostedSaleDisplay): number | null {
  const native = recordedNativeSaleAmount(sale);
  if (native !== null) return native;
  const rate = lockedSaleRate(sale);
  if (rate !== null) return new Decimal(base(sale)).times(rate).toNumber();
  // No native evidence or historical rate: do not invent an original price.
  return null;
}

function resolveTranslatedSale(sale: PostedSaleDisplay, context: SaleDisplayCurrency): number | null {
  if (context.exchangeRate === null) return null;
  const translated =
    context.exchangeRate != null && Number.isFinite(context.exchangeRate) && context.exchangeRate > 0
      ? new Decimal(base(sale)).times(context.exchangeRate).toNumber()
      : context.convertToDisplay(base(sale));
  return Number.isFinite(translated) ? translated : null;
}

/** Display original posted local money, falling back to the locked sale rate.
 * USD-origin sales use the display quote; underlying USD amounts never change. */
export function resolveSaleDisplayAmount(sale: PostedSaleDisplay, context: SaleDisplayCurrency): number | null {
  const target = context.selectedCurrency;
  if (target === "USD") return base(sale);
  if (isPosLocalCurrency(target) && sale.currency === target) return resolveOriginalLocalSale(sale);
  return resolveTranslatedSale(sale, context);
}

export function formatPostedSaleDisplay(
  sale: PostedSaleDisplay | null | undefined,
  context: SaleDisplayCurrency
): string {
  const row = sale ?? {};
  if (!isPosLocalCurrency(context.selectedCurrency)) return context.formatAmount(base(row));
  const value = resolveSaleDisplayAmount(row, context);
  return value === null
    ? formatMoneyDisplay(base(row), { currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : formatMoneyDisplay(value, { currency: context.selectedCurrency });
}

/** Add amounts at displayed precision; never add USD to local money. */
export function formatPostedSalesTotal(
  sales: readonly PostedSaleDisplay[],
  context: SaleDisplayCurrency,
  divisor = 1
): string {
  const baseTotal = () => context.formatAmount(sales.reduce((sum, sale) => sum + base(sale), 0) / divisor);
  if (!isPosLocalCurrency(context.selectedCurrency) || sales.length === 0) return baseTotal();
  const amounts = sales.map((sale) => resolveSaleDisplayAmount(sale, context));
  if (amounts.every((amount) => amount === null)) {
    const usd = sales.reduce((sum, sale) => sum.plus(base(sale)), new Decimal(0));
    return formatMoneyDisplay(usd.div(divisor).toFixed(2), {
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (amounts.some((amount) => amount === null)) return "—";
  const places = context.selectedCurrency === "CFA" ? 0 : 2;
  const total = amounts.reduce<Decimal>(
    (sum, amount) =>
      amount === null ? sum : sum.plus(new Decimal(amount).toDecimalPlaces(places, Decimal.ROUND_HALF_UP)),
    new Decimal(0)
  );
  return formatMoneyDisplay(total.div(divisor).toFixed(places), { currency: context.selectedCurrency });
}
