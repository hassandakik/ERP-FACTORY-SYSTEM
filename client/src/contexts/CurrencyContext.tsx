import { useContext, useMemo, ReactNode } from "react";
import {
  convertForeignToUsd,
  convertUsdToDisplay,
  formatBaseCashAmount,
  formatCurrentCashTranslationFor,
  formatNewTransactionPreviewFor,
  formatUsdAmountIn,
} from "./currencyDisplayFormatting";
import { formatNativeMoney } from "@/lib/moneyDisplay";
import { CurrencyContextValueProvider, CurrencyContext, type Currency } from "./CurrencyContextValueProvider";
import { useCurrencyProviderState } from "./useCurrencyProviderState";
export type { Currency } from "./CurrencyContextValueProvider";

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const {
    isLoadingCompany,
    baseCurrency,
    displayCurrency,
    isMultiCurrency,
    selectedCurrency,
    isLoadingRate,
    exchangeRate,
    hasExchangeRate,
    setCurrency,
  } = useCurrencyProviderState();

  // Rebuilt only when the currency state changes, so the 99 consumers of this
  // context do not re-render on unrelated provider renders.
  const helpers = useMemo(() => {
    const displayState = { selectedCurrency, baseCurrency, displayCurrency, exchangeRate };
    return {
      toggleCurrency: () => {
        if (!displayCurrency) return;
        setCurrency(selectedCurrency === baseCurrency ? (displayCurrency as Currency) : (baseCurrency as Currency));
      },
      convertToDisplay: (usdAmount: number): number => convertUsdToDisplay(displayState, usdAmount),
      convertToUSD: (amount: number): number => convertForeignToUsd(displayState, amount),
      formatAmountRaw: (amount: number | string | null | undefined): string =>
        formatNativeMoney(amount, selectedCurrency),
      formatTransactionAmount: (amount: number | string | null | undefined, currency: string): string =>
        formatNativeMoney(amount, currency),
      formatHistoricalBaseAmount: (amount: number | string | null | undefined): string =>
        formatNativeMoney(amount, "USD"),
      formatAmount: (amount: number | string | null | undefined, currency?: Currency): string =>
        formatUsdAmountIn(displayState, amount, currency),
      formatCashAmount: (amount: number | string | null | undefined): string =>
        formatBaseCashAmount(displayState, amount),
      formatCurrentCashTranslation: (
        nativeAmount: number | string | null | undefined,
        nativeCurrency: string
      ): string => formatCurrentCashTranslationFor(displayState, nativeAmount, nativeCurrency),
      formatNewTransactionPreview: (amount: number | string | null | undefined): string =>
        formatNewTransactionPreviewFor(displayState, amount),
    };
  }, [selectedCurrency, baseCurrency, displayCurrency, exchangeRate, setCurrency]);

  return (
    <CurrencyContextValueProvider
      selectedCurrency={selectedCurrency}
      setCurrency={setCurrency}
      toggleCurrency={helpers.toggleCurrency}
      exchangeRate={exchangeRate}
      isLoadingRate={isLoadingRate}
      isLoadingCompany={isLoadingCompany}
      baseCurrency={baseCurrency}
      displayCurrency={displayCurrency}
      isMultiCurrency={isMultiCurrency}
      hasExchangeRate={hasExchangeRate}
      formatAmount={helpers.formatAmount}
      formatAmountRaw={helpers.formatAmountRaw}
      formatCashAmount={helpers.formatCashAmount}
      formatTransactionAmount={helpers.formatTransactionAmount}
      formatHistoricalBaseAmount={helpers.formatHistoricalBaseAmount}
      formatCurrentCashTranslation={helpers.formatCurrentCashTranslation}
      formatNewTransactionPreview={helpers.formatNewTransactionPreview}
      convertToDisplay={helpers.convertToDisplay}
      convertToUSD={helpers.convertToUSD}
      children={children}
    />
  );
}

export function useCurrencyContext() {
  const context = useContext(CurrencyContext);
  if (context === undefined) {
    throw new Error("useCurrencyContext must be used within a CurrencyProvider");
  }
  return context;
}
