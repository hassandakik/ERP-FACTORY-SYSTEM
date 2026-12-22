export function validateEffectiveDate(voucherEffectiveDate: string, date: string) {
  if (voucherEffectiveDate && voucherEffectiveDate !== date) {
    throw new Error("FX agent Payment Voucher requires the effective date to match the voucher date");
  }
}

export function validateUsdAmount(fxPayoutCurrency: "EUR" | "USD", fxPaymentRate: string) {
  if (fxPayoutCurrency === "USD" && (!/^\d+(?:\.\d{1,10})?$/.test(fxPaymentRate) || Number(fxPaymentRate) <= 0)) {
    throw new Error("Enter the negotiated USD per EUR payment rate");
  }
}

export function validateUsdCurrency(fxPayoutCurrency: "EUR" | "USD", selectedCurrency: string) {
  if (fxPayoutCurrency === "USD" && selectedCurrency !== "USD") {
    throw new Error("Select USD as the display currency before entering a USD payout");
  }
}

export function isBalancePending(fxSupplierBalanceLoading: boolean, eurAmount: number) {
  return fxSupplierBalanceLoading || !Number.isFinite(eurAmount) || eurAmount <= 0;
}

export function resolveEuroMode(fxPayoutCurrency: "EUR" | "USD", amount: number, rate: number) {
  const directEur = fxPayoutCurrency === "EUR";
  const eurAmount = directEur ? amount : rate > 0 ? amount / rate : 0;
  return { directEur, eurAmount };
}
