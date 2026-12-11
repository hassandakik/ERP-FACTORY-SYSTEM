// Extracted from ./CurrencyContext.tsx
import { createContext, useMemo, ReactNode } from "react";
import { type SupportedAccountingCurrency } from "@shared/currencyCatalog";

export type Currency = SupportedAccountingCurrency;

interface CurrencyContextType {
  selectedCurrency: Currency;
  setCurrency: (currency: Currency) => void;
  toggleCurrency: () => void;
  exchangeRate: number | null;
  isLoadingRate: boolean;
  isLoadingCompany: boolean;
  baseCurrency: string;
  displayCurrency: string | null;
  isMultiCurrency: boolean;
  /** False when a non-USD configured currency has no valid company-specific rate. */
  hasExchangeRate: boolean;
  /** Converts USD → display currency and formats with symbol */
  formatAmount: (amount: number | string | null | undefined, currency?: Currency) => string;
  /** Formats amount as-is in the selected currency WITHOUT conversion.
   *  Use this for values already stored in the display currency (e.g. customer balances in CFA). */
  formatAmountRaw: (amount: number | string | null | undefined) => string;
  /** For amounts stored in CFA: shows CFA as-is, divides by rate to show USD.
   *  e.g. CFA 5,600,000 ÷ 551 = $10,162 when in USD mode. */
  formatCashAmount: (amount: number | string | null | undefined) => string;
  /**
   * Format an amount that is ALREADY in a specific transaction currency.
   * No conversion is applied — the amount is formatted with its own symbol.
   * Use for displaying transaction-currency amounts from voucher_entries.transactionDebitAmount etc.
   */
  formatTransactionAmount: (amount: number | string | null | undefined, currency: string) => string;
  /**
   * Format a historical base (USD) amount.
   * Always shows in USD regardless of the user's selected display currency.
   * Historical amounts must never be re-translated with the current rate.
   */
  formatHistoricalBaseAmount: (amount: number | string | null | undefined) => string;
  /**
   * Format a native (non-USD) cash/bank balance translated to the selected currency at the CURRENT rate.
   * Use for balance-sheet current-translation displays only — never for historical accounting.
   * @param nativeAmount  The stored native-currency amount (e.g. CFA balance).
   * @param nativeCurrency  The currency of that amount (e.g. "CFA").
   */
  formatCurrentCashTranslation: (nativeAmount: number | string | null | undefined, nativeCurrency: string) => string;
  /**
   * Format a new-transaction preview amount (uses the CURRENT company rate).
   * Use in transaction entry forms to show both currencies before posting.
   * @param amount  Amount in the selected (display) currency.
   */
  formatNewTransactionPreview: (amount: number | string | null | undefined) => string;
  convertToDisplay: (usdAmount: number) => number;
  convertToUSD: (displayAmount: number) => number;
}

export const CurrencyContext = createContext<CurrencyContextType | undefined>(undefined);

export function CurrencyContextValueProvider({
  selectedCurrency,
  setCurrency,
  toggleCurrency,
  exchangeRate,
  isLoadingRate,
  isLoadingCompany,
  baseCurrency,
  displayCurrency,
  isMultiCurrency,
  hasExchangeRate,
  formatAmount,
  formatAmountRaw,
  formatCashAmount,
  formatTransactionAmount,
  formatHistoricalBaseAmount,
  formatCurrentCashTranslation,
  formatNewTransactionPreview,
  convertToDisplay,
  convertToUSD,
  children,
}: {
  selectedCurrency:
    | "USD"
    | "CFA"
    | "XOF"
    | "XAF"
    | "EUR"
    | "AUD"
    | "GBP"
    | "CNY"
    | "NGN"
    | "GHS"
    | "CDF"
    | "JPY"
    | "CAD"
    | "CHF"
    | "ZMW";
  setCurrency: (currency: Currency) => void;
  toggleCurrency: () => void;
  exchangeRate: number | null;
  isLoadingRate: boolean;
  isLoadingCompany: boolean;
  baseCurrency: string;
  displayCurrency: string | null;
  isMultiCurrency: boolean;
  hasExchangeRate: boolean;
  formatAmount: (amount: number | string | null | undefined, currency?: Currency) => string;
  formatAmountRaw: (amount: number | string | null | undefined) => string;
  formatCashAmount: (amount: number | string | null | undefined) => string;
  formatTransactionAmount: (amount: number | string | null | undefined, currency: string) => string;
  formatHistoricalBaseAmount: (amount: number | string | null | undefined) => string;
  formatCurrentCashTranslation: (nativeAmount: number | string | null | undefined, nativeCurrency: string) => string;
  formatNewTransactionPreview: (amount: number | string | null | undefined) => string;
  convertToDisplay: (usdAmount: number) => number;
  convertToUSD: (amount: number) => number;
  children: ReactNode;
}) {
  const value = useMemo<CurrencyContextType>(
    () => ({
      selectedCurrency,
      setCurrency,
      toggleCurrency,
      exchangeRate,
      isLoadingRate,
      isLoadingCompany,
      baseCurrency,
      displayCurrency,
      isMultiCurrency,
      hasExchangeRate,
      formatAmount,
      formatAmountRaw,
      formatCashAmount,
      formatTransactionAmount,
      formatHistoricalBaseAmount,
      formatCurrentCashTranslation,
      formatNewTransactionPreview,
      convertToDisplay,
      convertToUSD,
    }),
    [
      selectedCurrency,
      setCurrency,
      toggleCurrency,
      exchangeRate,
      isLoadingRate,
      isLoadingCompany,
      baseCurrency,
      displayCurrency,
      isMultiCurrency,
      hasExchangeRate,
      formatAmount,
      formatAmountRaw,
      formatCashAmount,
      formatTransactionAmount,
      formatHistoricalBaseAmount,
      formatCurrentCashTranslation,
      formatNewTransactionPreview,
      convertToDisplay,
      convertToUSD,
    ]
  );
  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}
