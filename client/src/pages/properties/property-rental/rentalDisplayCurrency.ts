import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { rentalUnitTotals } from "@/properties/hooks/useRentalOverview";
import type { Unit } from "./types";

export type RentalDisplayState = {
  selectedCurrency: string;
  baseCurrency: string;
  displayCurrency: string | null;
  exchangeRate: number | null;
  hasExchangeRate: boolean;
};

export function isKwachaRentalDisplay(state: RentalDisplayState): boolean {
  return state.baseCurrency === "USD" && state.displayCurrency === "ZMW";
}

/** Current presentation only: the contract and all posted ledger values remain native. */
export function rentalDisplayFactor(currency: string | null | undefined, state: RentalDisplayState): number | null {
  const source = currency?.trim().toUpperCase();
  const target = state.selectedCurrency;
  if (!source) return null;
  if (source === target) return 1;
  if (!isKwachaRentalDisplay(state) || !state.hasExchangeRate || !state.exchangeRate ||
      !Number.isFinite(state.exchangeRate) || state.exchangeRate <= 0) return null;
  if (source === "ZMW" && target === "USD") return 1 / state.exchangeRate;
  if (source === "USD" && target === "ZMW") return state.exchangeRate;
  return null;
}

export function rentalDisplayTotals(units: readonly Unit[], state: RentalDisplayState) {
  const projected: Unit[] = [];
  for (const unit of units) {
    if (!unit.contract || unit.isInternalLeaseProjection) continue;
    const factor = rentalDisplayFactor(unit.contract.currency, state);
    if (factor === null) return null;
    const scale = (amount: string | number | null | undefined) => Number(amount ?? 0) * factor;
    const values = [unit.contract.rentalAmount, unit.guaranteeRemaining ?? unit.contract.guaranteeAmount,
      unit.outstanding, unit.prepaidCredit, unit.totalPaid];
    if (values.some((amount) => !Number.isFinite(scale(amount)))) return null;
    projected.push({
      ...unit,
      contract: { ...unit.contract, rentalAmount: String(scale(unit.contract.rentalAmount)),
        guaranteeAmount: String(scale(unit.contract.guaranteeAmount)) },
      guaranteeRemaining: scale(unit.guaranteeRemaining ?? unit.contract.guaranteeAmount),
      outstanding: unit.outstanding == null ? null : scale(unit.outstanding),
      prepaidCredit: scale(unit.prepaidCredit),
      totalPaid: scale(unit.totalPaid),
    });
  }
  return rentalUnitTotals(projected);
}

export function useRentalDisplayMoney() {
  const state = useCurrencyContext();
  return (amount: string | number | null | undefined, currency?: string) => {
    if (!isKwachaRentalDisplay(state)) return formatMoneyDisplay(amount, { currency: currency || "USD" });
    if (amount == null) return "—";
    if (!currency) return "Unverified currency";
    const factor = rentalDisplayFactor(currency, state);
    if (factor === null) return formatMoneyDisplay(amount, { currency });
    if (factor === 1) return formatMoneyDisplay(amount, { currency: state.selectedCurrency });
    return formatMoneyDisplay(Number(amount) * factor, { currency: state.selectedCurrency });
  };
}
