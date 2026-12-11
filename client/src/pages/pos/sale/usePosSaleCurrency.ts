// The currency the POS grid shows and the rate that turns it into USD.
import { useCurrencyContext, type Currency } from "@/contexts/CurrencyContext";
import { isSupportedAccountingCurrency } from "@shared/currencyCatalog";
import type { PosEditVoucher } from "../pos-components/posTypes";
import { usePosZmwSaleRate } from "../hooks/usePosZmwSaleRate";
import type { PosSaleCurrency } from "./posSaleContracts";

export interface PosSaleCurrencyInput {
  editVoucherId?: string;
  editVoucher?: PosEditVoucher | null;
  displayCurrency: string | null;
  baseCurrency?: string;
  selectedCurrency: Currency;
  dailyExchangeRate: number | null;
  /** The approved USD/ZMW rate of the sale date (new ZMW sales only). */
  datedZmwRate: number | null;
  isFetchingDatedZmwRate: boolean;
}

/** Pure: which currency and rate a new or edited sale uses. */
export function resolvePosSaleCurrency(input: PosSaleCurrencyInput): PosSaleCurrency {
  const { editVoucherId, editVoucher, displayCurrency, selectedCurrency } = input;
  const editedCurrency = editVoucherId && editVoucher?.currency;
  // Display choice is independent of the original posting currency.
  const editingLocalSale =
    (editedCurrency === "ZMW" || editedCurrency === "CFA") &&
    (editedCurrency === displayCurrency || editedCurrency === input.baseCurrency);
  const editingUsdSale = editedCurrency === "USD" && Boolean(displayCurrency);
  const exchangeRate = saleExchangeRate(input, editingLocalSale, editingUsdSale);
  const activeCurrency: Currency =
    editingLocalSale || editingUsdSale
      ? selectedCurrency !== "USD" && !exchangeRate
        ? "USD"
        : selectedCurrency
      : displayCurrency
        ? (editedCurrency === displayCurrency || editedCurrency === "USD") &&
          typeof editedCurrency === "string" &&
          isSupportedAccountingCurrency(editedCurrency)
          ? editedCurrency
          : selectedCurrency
        : "USD";
  return { activeCurrency, exchangeRate, editingLocalSale, ...(editingUsdSale ? { editingUsdSale } : {}) };
}

/** Pure: the rate that turns the grid currency into USD. */
function saleExchangeRate(
  input: PosSaleCurrencyInput,
  editingLocalSale: boolean,
  editingUsdSale: boolean
): number | null {
  const { editVoucherId, editVoucher, displayCurrency } = input;
  const editLockedRate = editVoucherId && editVoucher?.exchangeRate ? Number(editVoucher.exchangeRate) : null;
  const lockedRate = editLockedRate && Number.isFinite(editLockedRate) && editLockedRate > 0 ? editLockedRate : null;
  // A USD-origin sale has no locked foreign rate. The current quote is only a view.
  if (editingUsdSale) {
    const rate = input.dailyExchangeRate;
    return rate && Number.isFinite(rate) && rate > 0 ? rate : null;
  }
  if (displayCurrency === "ZMW") {
    if (editVoucherId) return lockedRate;
    const approvedZmwRate = input.datedZmwRate;
    return !input.isFetchingDatedZmwRate && approvedZmwRate && Number.isFinite(approvedZmwRate) && approvedZmwRate > 0
      ? approvedZmwRate
      : null;
  }
  // A CFA sale is edited at the rate it was sold at, never today's.
  return editingLocalSale ? lockedRate : input.dailyExchangeRate;
}

export function usePosSaleCurrency(input: {
  companyId?: number;
  editVoucherId?: string;
  editVoucher?: PosEditVoucher | null;
  saleDate: string;
}): PosSaleCurrency {
  const { selectedCurrency, exchangeRate: dailyExchangeRate, displayCurrency, baseCurrency } = useCurrencyContext();
  // Zambia posting uses the approved rate of the sale date, never the
  // browser's current rate for an earlier sale date (cash and credit alike).
  const { datedZmwRate, isFetchingDatedZmwRate } = usePosZmwSaleRate({
    companyId: input.companyId,
    displayCurrency,
    saleDate: input.saleDate,
    editVoucherId: input.editVoucherId,
  });
  return resolvePosSaleCurrency({
    editVoucherId: input.editVoucherId,
    editVoucher: input.editVoucher,
    displayCurrency,
    baseCurrency,
    selectedCurrency,
    dailyExchangeRate,
    datedZmwRate: Number(datedZmwRate?.rate),
    isFetchingDatedZmwRate,
  });
}
