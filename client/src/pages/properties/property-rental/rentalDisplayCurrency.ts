import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { rentalUnitTotals } from "@/hooks/rental/useRentalOverview";
import type { Unit } from "./types";
import { propertyRentalText } from "@/i18n/catalog/property-rental";

export type RentalDisplayState = {
  selectedCurrency: string;
  baseCurrency: string;
  displayCurrency: string | null;
  exchangeRate: number | null;
  hasExchangeRate: boolean;
};

function localRentalCurrency(state: RentalDisplayState): "ZMW" | "CFA" | null {
  if (state.baseCurrency === "CFA" && state.displayCurrency === "USD") return "CFA";
  if (state.baseCurrency !== "USD") return null;
  return state.displayCurrency === "ZMW" || state.displayCurrency === "CFA" ? state.displayCurrency : null;
}

export function isLocalRentalDisplay(state: RentalDisplayState): boolean {
  return localRentalCurrency(state) !== null;
}

function validRentalRate(state: RentalDisplayState): number | null {
  const rate = state.exchangeRate;
  return state.hasExchangeRate && rate !== null && Number.isFinite(rate) && rate > 0 ? rate : null;
}

/** Current presentation only: the contract and all posted ledger values remain native. */
export function rentalDisplayFactor(currency: string | null | undefined, state: RentalDisplayState): number | null {
  const source = currency?.trim().toUpperCase();
  const target = state.selectedCurrency;
  if (!source) return null;
  if (source === target) return 1;
  const local = localRentalCurrency(state);
  const rate = validRentalRate(state);
  if (!local || rate === null) return null;
  if (source === local && target === "USD") return 1 / rate;
  if (source === "USD" && target === local) return rate;
  return null;
}

export function rentalDisplayTotals(units: readonly Unit[], state: RentalDisplayState) {
  const projected: Unit[] = [];
  for (const unit of units) {
    if (!unit.contract || unit.isInternalLeaseProjection) continue;
    const factor = rentalDisplayFactor(unit.contract.currency, state);
    if (factor === null) return null;
    const scale = (amount: string | number | null | undefined) => Number(amount ?? 0) * factor;
    const values = [
      unit.contract.rentalAmount,
      unit.guaranteeRemaining ?? unit.contract.guaranteeAmount,
      unit.outstanding,
      unit.prepaidCredit,
      unit.totalPaid,
    ];
    if (values.some((amount) => !Number.isFinite(scale(amount)))) return null;
    projected.push({
      ...unit,
      contract: {
        ...unit.contract,
        rentalAmount: String(scale(unit.contract.rentalAmount)),
        guaranteeAmount: String(scale(unit.contract.guaranteeAmount)),
      },
      guaranteeRemaining: scale(unit.guaranteeRemaining ?? unit.contract.guaranteeAmount),
      outstanding: unit.outstanding == null ? null : scale(unit.outstanding),
      prepaidCredit: scale(unit.prepaidCredit),
      totalPaid: scale(unit.totalPaid),
    });
  }
  return rentalUnitTotals(projected);
}

export function formatRentalViewingAmount(
  amount: string | number | null | undefined,
  currency: string | null | undefined,
  state: RentalDisplayState
): string {
  if (amount == null) return "—";
  if (!currency?.trim()) return propertyRentalText("property-rental.unverifiedCurrency");
  if (!isLocalRentalDisplay(state)) return formatMoneyDisplay(amount, { currency });
  const factor = rentalDisplayFactor(currency, state);
  if (factor === null) return formatMoneyDisplay(amount, { currency });
  if (factor === 1) return formatMoneyDisplay(amount, { currency: state.selectedCurrency });
  return formatMoneyDisplay(Number(amount) * factor, { currency: state.selectedCurrency });
}

export function useRentalDisplayMoney() {
  const state = useCurrencyContext();
  return (amount: string | number | null | undefined, currency?: string | null) =>
    formatRentalViewingAmount(amount, currency, state);
}
