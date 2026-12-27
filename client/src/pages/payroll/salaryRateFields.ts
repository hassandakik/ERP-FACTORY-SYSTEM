/** The `salaryExchangeRate` a ZMW salary is saved with: the live rate when the form is saved. */
export function salaryRateFields(salaryCurrency: string | undefined, exchangeRate: number | string | null | undefined) {
  return salaryCurrency === "ZMW"
    ? { salaryExchangeRate: exchangeRate == null ? undefined : String(exchangeRate) }
    : {};
}
