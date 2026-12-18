import { useContext, type ContextType, type ReactNode } from "react";
import { render, type RenderOptions } from "@testing-library/react";
import { CurrencyContext } from "@/contexts/CurrencyContextValueProvider";
import { formatNativeMoney } from "@/lib/moneyDisplay";

const usdAmount = (amount: number | string | null | undefined) => formatNativeMoney(amount, "USD");
/** The USD-only currency context value, for tests that mount their own provider. */
export const usdContext: NonNullable<ContextType<typeof CurrencyContext>> = {
  selectedCurrency: "USD",
  baseCurrency: "USD",
  displayCurrency: null,
  exchangeRate: null,
  isLoadingRate: false,
  isLoadingCompany: false,
  isMultiCurrency: false,
  hasExchangeRate: true,
  setCurrency: () => undefined,
  toggleCurrency: () => undefined,
  formatAmount: (amount, currency = "USD") => formatNativeMoney(amount, currency),
  formatAmountRaw: usdAmount,
  formatCashAmount: usdAmount,
  formatHistoricalBaseAmount: usdAmount,
  formatTransactionAmount: formatNativeMoney,
  formatCurrentCashTranslation: formatNativeMoney,
  formatNewTransactionPreview: usdAmount,
  convertToDisplay: (amount) => amount,
  convertToUSD: (amount) => amount,
};

/** Legacy isolated page tests model a USD-only company. Full currency-switch
 * tests use the real CurrencyProvider through renderPage instead. */
export function TestUsdCurrencyProvider({ children }: { children: ReactNode }) {
  const existing = useContext(CurrencyContext);
  return <CurrencyContext.Provider value={existing ?? usdContext}>{children}</CurrencyContext.Provider>;
}

export function renderWithTestUsdCurrency(ui: ReactNode, options?: RenderOptions) {
  const Outer = options?.wrapper;
  function CurrencyWrapper({ children }: { children: ReactNode }) {
    const content = <TestUsdCurrencyProvider>{children}</TestUsdCurrencyProvider>;
    return Outer ? <Outer>{content}</Outer> : content;
  }
  return render(ui, { ...options, wrapper: CurrencyWrapper });
}
