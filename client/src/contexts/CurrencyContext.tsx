import { useContext, ReactNode } from "react";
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

  const toggleCurrency = () => {
    if (!displayCurrency) return;
    setCurrency(selectedCurrency === baseCurrency ? (displayCurrency as Currency) : (baseCurrency as Currency));
  };

  const displayState = { selectedCurrency, baseCurrency, displayCurrency, exchangeRate };

  const convertToDisplay = (usdAmount: number): number => convertUsdToDisplay(displayState, usdAmount);

  const convertToUSD = (amount: number): number => convertForeignToUsd(displayState, amount);

  const formatAmountRaw = (amount: number | string | null | undefined): string =>
    formatNativeMoney(amount, selectedCurrency);

  const formatTransactionAmount = (amount: number | string | null | undefined, currency: string): string =>
    formatNativeMoney(amount, currency);

  const formatHistoricalBaseAmount = (amount: number | string | null | undefined): string =>
    formatNativeMoney(amount, "USD");

  const formatAmount = (amount: number | string | null | undefined, currency?: Currency): string =>
    formatUsdAmountIn(displayState, amount, currency);

  const formatCashAmount = (amount: number | string | null | undefined): string =>
    formatBaseCashAmount(displayState, amount);

  const formatCurrentCashTranslation = (
    nativeAmount: number | string | null | undefined,
    nativeCurrency: string
  ): string => formatCurrentCashTranslationFor(displayState, nativeAmount, nativeCurrency);

  const formatNewTransactionPreview = (amount: number | string | null | undefined): string =>
    formatNewTransactionPreviewFor(displayState, amount);

  return (
    <CurrencyContextValueProvider
      selectedCurrency={selectedCurrency}
      setCurrency={setCurrency}
      toggleCurrency={toggleCurrency}
      exchangeRate={exchangeRate}
      isLoadingRate={isLoadingRate}
      isLoadingCompany={isLoadingCompany}
      baseCurrency={baseCurrency}
      displayCurrency={displayCurrency}
      isMultiCurrency={isMultiCurrency}
      hasExchangeRate={hasExchangeRate}
      formatAmount={formatAmount}
      formatAmountRaw={formatAmountRaw}
      formatCashAmount={formatCashAmount}
      formatTransactionAmount={formatTransactionAmount}
      formatHistoricalBaseAmount={formatHistoricalBaseAmount}
      formatCurrentCashTranslation={formatCurrentCashTranslation}
      formatNewTransactionPreview={formatNewTransactionPreview}
      convertToDisplay={convertToDisplay}
      convertToUSD={convertToUSD}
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
