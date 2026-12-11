import Decimal from "decimal.js";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { postedPosZmwAmount } from "../pos/posdaybook/zmwDisplay";
import type { POSTransaction } from "./types";

type SaleAmount = Pick<POSTransaction, "totalAmount" | "currency" | "exchangeRate" | "nativeZmwTotal">;

interface SalesDetailsCurrency {
  selectedCurrency: string;
  convertToDisplay: (amount: number) => number;
  formatAmount: (amount: number) => string;
}

// Use the same native-first, locked-rate fallback as POS. Only USD-origin
// sales (and legacy rows without a usable native amount) use display FX.
function zmwAmount(sale: SaleAmount, currency: SalesDetailsCurrency): number | null {
  const amount = postedPosZmwAmount(sale) ?? currency.convertToDisplay(sale.totalAmount);
  return Number.isFinite(amount) ? amount : null;
}

export function formatSalesDetailsAmount(sale: SaleAmount, currency: SalesDetailsCurrency): string {
  if (currency.selectedCurrency !== "ZMW") return currency.formatAmount(sale.totalAmount);
  const native = zmwAmount(sale, currency);
  return native === null
    ? currency.formatAmount(sale.totalAmount)
    : formatMoneyDisplay(native, { currency: "ZMW" });
}

export function formatSalesDetailsTotal(sales: readonly SaleAmount[], currency: SalesDetailsCurrency): string {
  const baseTotal = () => currency.formatAmount(sales.reduce((sum, sale) => sum + sale.totalAmount, 0));
  if (currency.selectedCurrency !== "ZMW") return baseTotal();

  const amounts = sales.map((sale) => zmwAmount(sale, currency));
  if (amounts.every((amount) => amount === null)) return baseTotal();
  // Without a rate for the remaining USD rows, do not sum unlike currencies.
  if (amounts.some((amount) => amount === null)) return "—";

  const total = amounts.reduce<Decimal>(
    (sum, amount) => sum.plus(new Decimal(amount!).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)),
    new Decimal(0)
  );
  return formatMoneyDisplay(total.toFixed(2), { currency: "ZMW" });
}
