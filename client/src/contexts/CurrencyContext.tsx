import { useContext, ReactNode } from "react";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";
import { CurrencyContextValueProvider, CurrencyContext, type Currency } from "./CurrencyContextValueProvider";
import { useCurrencyProviderState } from "./useCurrencyProviderState";
export type { Currency } from "./CurrencyContextValueProvider";

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const currencyProviderState = useCurrencyProviderState();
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
  } = currencyProviderState;

  const toggleCurrency = () => {
    if (!displayCurrency) return;
    setCurrency(selectedCurrency === baseCurrency ? (displayCurrency as Currency) : (baseCurrency as Currency));
  };

  // Keep original USD text spacing and zero-decimal CFA presentation. ZMW
  // always uses two decimal places (ngwee): K250.00.
  const native = (amount: number | string | null | undefined, currency: string): string => {
    if (amount === null || amount === undefined || amount === "") return "";
    const number = typeof amount === "number" ? amount : Number(amount);
    if (!Number.isFinite(number)) return "";
    const code = normalizeAccountingCurrencyAlias(currency);
    if (code === "USD") {
      const whole = Math.abs(number) % 1 === 0;
      return (
        "$ " + number.toLocaleString(undefined, { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })
      );
    }
    if (code === "CFA") return "CFA " + Math.round(number).toLocaleString(undefined, { maximumFractionDigits: 0 });
    return formatMoneyDisplay(number, { currency: code });
  };

  const convertToDisplay = (usdAmount: number): number => {
    if (selectedCurrency === "USD") return usdAmount;
    if (exchangeRate && selectedCurrency === displayCurrency) return usdAmount * exchangeRate;
    if (baseCurrency === "CFA" && displayCurrency === "USD" && selectedCurrency === "CFA" && exchangeRate) {
      return usdAmount * exchangeRate;
    }
    // Preserve the existing Mali numerical display fallback; for Zambia an
    // unresolved conversion is invalid rather than an invented ZMW amount.
    return selectedCurrency === "CFA" ? usdAmount : Number.NaN;
  };

  // Unchanged contract: an amount in the company's foreign currency divided by
  // the pair rate whenever one exists (Mali callers rely on this regardless of
  // the toggle). Without a rate, CFA keeps its legacy pass-through; a Kwacha
  // amount is never silently treated as USD.
  const convertToUSD = (amount: number): number => {
    if (exchangeRate) return amount / exchangeRate;
    return displayCurrency === "ZMW" ? Number.NaN : amount;
  };

  const formatAmountRaw = (amount: number | string | null | undefined): string => native(amount, selectedCurrency);

  const formatTransactionAmount = (amount: number | string | null | undefined, currency: string): string =>
    native(amount, currency);

  const formatHistoricalBaseAmount = (amount: number | string | null | undefined): string => native(amount, "USD");

  const formatAmount = (amount: number | string | null | undefined, currency?: Currency): string => {
    if (amount === null || amount === undefined) return "";
    const value = typeof amount === "number" ? amount : Number(amount);
    if (!Number.isFinite(value)) return "";
    const destination = currency ?? selectedCurrency;
    if (destination === "USD") return native(value, "USD");
    if (destination === displayCurrency && exchangeRate) {
      return native(value * exchangeRate, destination);
    }
    if (baseCurrency === "CFA" && displayCurrency === "USD" && destination === "CFA" && exchangeRate) {
      return native(value * exchangeRate, "CFA");
    }
    // Missing rate: display the original USD amount instead of a fabricated
    // number with a foreign currency prefix. Existing Mali behavior retained.
    return native(value, "USD");
  };

  const formatCashAmount = (amount: number | string | null | undefined): string => {
    if (amount === null || amount === undefined) return "";
    const value = typeof amount === "number" ? amount : Number(amount);
    if (!Number.isFinite(value)) return "";
    if (selectedCurrency === baseCurrency) return native(value, baseCurrency);
    if (!exchangeRate || !displayCurrency) return native(value, baseCurrency);
    if (baseCurrency === "USD") return native(value * exchangeRate, displayCurrency);
    // Backward compatibility: historic non-USD-base companies stored their
    // foreign-per-USD rate, so displaying USD uses division, not multiplication.
    if (displayCurrency === "USD") return native(value / exchangeRate, "USD");
    return native(value * exchangeRate, displayCurrency);
  };

  const formatCurrentCashTranslation = (
    nativeAmount: number | string | null | undefined,
    nativeCurrency: string
  ): string => {
    if (nativeAmount === null || nativeAmount === undefined) return "";
    const value = typeof nativeAmount === "number" ? nativeAmount : Number(nativeAmount);
    if (!Number.isFinite(value)) return "";
    const source = normalizeAccountingCurrencyAlias(nativeCurrency || baseCurrency);
    if (selectedCurrency === source) return native(value, source);
    if (baseCurrency === "USD" && displayCurrency && exchangeRate) {
      if (source === displayCurrency && selectedCurrency === "USD") return native(value / exchangeRate, "USD");
      if (source === "USD" && selectedCurrency === displayCurrency)
        return native(value * exchangeRate, displayCurrency);
    }
    if (
      baseCurrency === "CFA" &&
      displayCurrency === "USD" &&
      source === "CFA" &&
      selectedCurrency === "USD" &&
      exchangeRate
    ) {
      return native(value / exchangeRate, "USD");
    }
    // An unrelated native currency or missing rate cannot be automatically
    // translated using the USD/ZMW company pair. Show native money honestly.
    return native(value, source);
  };

  const formatNewTransactionPreview = (amount: number | string | null | undefined): string => {
    if (amount === null || amount === undefined) return "";
    const value = typeof amount === "number" ? amount : Number(amount);
    if (!Number.isFinite(value) || value === 0) return "";
    const entry = native(value, selectedCurrency);
    if (!displayCurrency) return entry;
    if (!exchangeRate) return entry + " (exchange rate unavailable)";
    if (baseCurrency === "CFA" && displayCurrency === "USD") {
      if (selectedCurrency === "USD") return entry + " ≈ " + native(value * exchangeRate, "CFA");
      if (selectedCurrency === "CFA") return entry + " ≈ " + native(value / exchangeRate, "USD");
    }
    if (selectedCurrency === baseCurrency) return entry + " ≈ " + native(value * exchangeRate, displayCurrency);
    if (selectedCurrency === displayCurrency) return entry + " ≈ " + native(value / exchangeRate, baseCurrency);
    return entry;
  };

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
