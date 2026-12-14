import Decimal from "decimal.js";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import {
  isPosLocalCurrency,
  lockedSaleRate,
  recordedNativeSaleAmount,
  type PostedSaleDisplay,
  type SaleDisplayCurrency,
} from "@/lib/postedSalesDisplay";
import { resolvePostedZmwUnitPrices } from "@shared/posZmwMoney";
import { resolvePostedCfaUnitPrices } from "@shared/posCfaMoney";

type SaleLine = { quantity: string | number; sellingPrice: string | number };

export function saleLineDisplayFormatters(
  voucher: PostedSaleDisplay | null | undefined,
  lines: readonly SaleLine[],
  currency: SaleDisplayCurrency
) {
  const rate = voucher && lockedSaleRate(voucher);
  let nativeUnits: Decimal[] | null = null;
  if (
    voucher &&
    voucher.currency === currency.selectedCurrency &&
    isPosLocalCurrency(currency.selectedCurrency) &&
    rate
  ) {
    try {
      const native = recordedNativeSaleAmount(voucher);
      nativeUnits =
        currency.selectedCurrency === "ZMW"
          ? resolvePostedZmwUnitPrices(lines, rate, native)
          : resolvePostedCfaUnitPrices(lines, rate, native);
    } catch {
      // Nonstandard lines still have a recorded USD value.
    }
  }
  const format = (amount: Decimal) => formatMoneyDisplay(amount.toNumber(), { currency: currency.selectedCurrency });
  const isOriginalLocalView =
    voucher?.currency === currency.selectedCurrency && isPosLocalCurrency(currency.selectedCurrency);
  const fallback = (usd: number) =>
    isOriginalLocalView
      ? formatMoneyDisplay(usd, { currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : currency.formatAmount(usd);
  return {
    unit: (line: SaleLine, index: number) =>
      nativeUnits?.[index] != null ? format(nativeUnits[index]) : fallback(Number(line.sellingPrice)),
    total: (line: SaleLine, index: number) =>
      nativeUnits?.[index] != null
        ? format(nativeUnits[index].times(line.quantity))
        : fallback(new Decimal(line.quantity).times(line.sellingPrice).toNumber()),
  };
}
