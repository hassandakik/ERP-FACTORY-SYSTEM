import Decimal from "decimal.js";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { isPosLocalCurrency, lockedSaleRate, recordedNativeSaleAmount, type PostedSaleDisplay, type SaleDisplayCurrency } from "@/lib/postedSalesDisplay";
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
  if (voucher && voucher.currency === currency.selectedCurrency && isPosLocalCurrency(currency.selectedCurrency) && rate) {
    try {
      const native = recordedNativeSaleAmount(voucher);
      nativeUnits = currency.selectedCurrency === "ZMW"
        ? resolvePostedZmwUnitPrices(lines, rate, native)
        : resolvePostedCfaUnitPrices(lines, rate, native);
    } catch {
      // Nonstandard lines still have a recorded USD value.
    }
  }
  const format = (amount: Decimal) => formatMoneyDisplay(amount.toNumber(), { currency: currency.selectedCurrency });
  return {
    unit: (line: SaleLine, index: number) =>
      nativeUnits?.[index] != null
        ? format(nativeUnits[index])
        : currency.formatAmount(Number(line.sellingPrice)),
    total: (line: SaleLine, index: number) =>
      nativeUnits?.[index] != null
        ? format(nativeUnits[index].times(line.quantity))
        : currency.formatAmount(Number(line.quantity) * Number(line.sellingPrice)),
  };
}
