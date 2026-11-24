// Extracted from ./CurrencyContext.tsx
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";

type AmountInput = number | string | null | undefined;

/** The company currency pair and toggle state every conversion reads. */
export interface CurrencyDisplayState {
  selectedCurrency: string;
  baseCurrency: string;
  displayCurrency: string | null | undefined;
  exchangeRate: number | null | undefined;
}

// Keep original USD text spacing and zero-decimal CFA presentation. ZMW
// always uses two decimal places (ngwee): K250.00.
export function formatNativeMoney(amount: AmountInput, currency: string): string {
  if (amount === null || amount === undefined || amount === "") return "";
  const number = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(number)) return "";
  const code = normalizeAccountingCurrencyAlias(currency);
  if (code === "USD") {
    const whole = Math.abs(number) % 1 === 0;
    return "$ " + number.toLocaleString(undefined, { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  }
  if (code === "CFA") return "CFA " + Math.round(number).toLocaleString(undefined, { maximumFractionDigits: 0 });
  return formatMoneyDisplay(number, { currency: code });
}

/** The amount as a finite number, or null for a missing or non-numeric amount. */
function finiteAmount(amount: AmountInput): number | null {
  if (amount === null || amount === undefined) return null;
  const value = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(value)) return null;
  return value;
}

/** Mali companies (CFA base, USD display) translate CFA through the pair rate. */
function isCfaBaseWithUsdDisplay({ baseCurrency, displayCurrency }: CurrencyDisplayState): boolean {
  return baseCurrency === "CFA" && displayCurrency === "USD";
}

export function convertUsdToDisplay(state: CurrencyDisplayState, usdAmount: number): number {
  const { selectedCurrency, displayCurrency, exchangeRate } = state;
  if (selectedCurrency === "USD") return usdAmount;
  if (exchangeRate && selectedCurrency === displayCurrency) return usdAmount * exchangeRate;
  if (isCfaBaseWithUsdDisplay(state) && selectedCurrency === "CFA" && exchangeRate) {
    return usdAmount * exchangeRate;
  }
  // Preserve the existing Mali numerical display fallback; for Zambia an
  // unresolved conversion is invalid rather than an invented ZMW amount.
  return selectedCurrency === "CFA" ? usdAmount : Number.NaN;
}

// Unchanged contract: an amount in the company's foreign currency divided by
// the pair rate whenever one exists (Mali callers rely on this regardless of
// the toggle). Without a rate, CFA keeps its legacy pass-through; a Kwacha
// amount is never silently treated as USD.
export function convertForeignToUsd({ displayCurrency, exchangeRate }: CurrencyDisplayState, amount: number): number {
  if (exchangeRate) return amount / exchangeRate;
  return displayCurrency === "ZMW" ? Number.NaN : amount;
}

export function formatUsdAmountIn(state: CurrencyDisplayState, amount: AmountInput, currency?: string): string {
  const value = finiteAmount(amount);
  if (value === null) return "";
  const { selectedCurrency, displayCurrency, exchangeRate } = state;
  const destination = currency ?? selectedCurrency;
  if (destination === "USD") return formatNativeMoney(value, "USD");
  if (destination === displayCurrency && exchangeRate) {
    return formatNativeMoney(value * exchangeRate, destination);
  }
  if (isCfaBaseWithUsdDisplay(state) && destination === "CFA" && exchangeRate) {
    return formatNativeMoney(value * exchangeRate, "CFA");
  }
  // Missing rate: display the original USD amount instead of a fabricated
  // number with a foreign currency prefix. Existing Mali behavior retained.
  return formatNativeMoney(value, "USD");
}

export function formatBaseCashAmount(state: CurrencyDisplayState, amount: AmountInput): string {
  const value = finiteAmount(amount);
  if (value === null) return "";
  const { selectedCurrency, baseCurrency, displayCurrency, exchangeRate } = state;
  if (selectedCurrency === baseCurrency) return formatNativeMoney(value, baseCurrency);
  if (!exchangeRate || !displayCurrency) return formatNativeMoney(value, baseCurrency);
  if (baseCurrency === "USD") return formatNativeMoney(value * exchangeRate, displayCurrency);
  // Backward compatibility: historic non-USD-base companies stored their
  // foreign-per-USD rate, so displaying USD uses division, not multiplication.
  if (displayCurrency === "USD") return formatNativeMoney(value / exchangeRate, "USD");
  return formatNativeMoney(value * exchangeRate, displayCurrency);
}

/** A USD-base company's pair translation of native cash, or null when the pair does not apply. */
function translateUsdBaseCash(state: CurrencyDisplayState, value: number, source: string): string | null {
  const { selectedCurrency, baseCurrency, displayCurrency, exchangeRate } = state;
  if (baseCurrency === "USD" && displayCurrency && exchangeRate) {
    if (source === displayCurrency && selectedCurrency === "USD") return formatNativeMoney(value / exchangeRate, "USD");
    if (source === "USD" && selectedCurrency === displayCurrency)
      return formatNativeMoney(value * exchangeRate, displayCurrency);
  }
  return null;
}

export function formatCurrentCashTranslationFor(
  state: CurrencyDisplayState,
  nativeAmount: AmountInput,
  nativeCurrency: string
): string {
  const value = finiteAmount(nativeAmount);
  if (value === null) return "";
  const { selectedCurrency, baseCurrency, exchangeRate } = state;
  const source = normalizeAccountingCurrencyAlias(nativeCurrency || baseCurrency);
  if (selectedCurrency === source) return formatNativeMoney(value, source);
  const usdBaseTranslation = translateUsdBaseCash(state, value, source);
  if (usdBaseTranslation !== null) return usdBaseTranslation;
  if (isCfaBaseWithUsdDisplay(state) && source === "CFA" && selectedCurrency === "USD" && exchangeRate) {
    return formatNativeMoney(value / exchangeRate, "USD");
  }
  // An unrelated native currency or missing rate cannot be automatically
  // translated using the USD/ZMW company pair. Show native money honestly.
  return formatNativeMoney(value, source);
}

/** The "≈ other currency" suffix of a new-transaction preview, or "" when none applies. */
function transactionPreviewEquivalent(
  state: CurrencyDisplayState,
  value: number,
  exchangeRate: number,
  displayCurrency: string
): string {
  const { selectedCurrency, baseCurrency } = state;
  if (isCfaBaseWithUsdDisplay(state)) {
    if (selectedCurrency === "USD") return " ≈ " + formatNativeMoney(value * exchangeRate, "CFA");
    if (selectedCurrency === "CFA") return " ≈ " + formatNativeMoney(value / exchangeRate, "USD");
  }
  if (selectedCurrency === baseCurrency) return " ≈ " + formatNativeMoney(value * exchangeRate, displayCurrency);
  if (selectedCurrency === displayCurrency) return " ≈ " + formatNativeMoney(value / exchangeRate, baseCurrency);
  return "";
}

export function formatNewTransactionPreviewFor(state: CurrencyDisplayState, amount: AmountInput): string {
  const value = finiteAmount(amount);
  if (value === null || value === 0) return "";
  const { selectedCurrency, displayCurrency, exchangeRate } = state;
  const entry = formatNativeMoney(value, selectedCurrency);
  if (!displayCurrency) return entry;
  if (!exchangeRate) return entry + " (exchange rate unavailable)";
  return entry + transactionPreviewEquivalent(state, value, exchangeRate, displayCurrency);
}
