import { vouchersText } from "@/i18n/catalog/vouchers";
export function validateEffectiveDate(voucherEffectiveDate: string, date: string) {
  if (voucherEffectiveDate && voucherEffectiveDate !== date) {
    throw new Error(vouchersText("vouchers.fxAgentPaymentVoucher"));
  }
}

export function validateUsdAmount(fxPayoutCurrency: "EUR" | "USD", fxPaymentRate: string) {
  if (fxPayoutCurrency === "USD" && (!/^\d+(?:\.\d{1,10})?$/.test(fxPaymentRate) || Number(fxPaymentRate) <= 0)) {
    throw new Error(vouchersText("vouchers.enterTheNegotiatedUsd"));
  }
}

export function validateUsdCurrency(fxPayoutCurrency: "EUR" | "USD", selectedCurrency: string) {
  if (fxPayoutCurrency === "USD" && selectedCurrency !== "USD") {
    throw new Error(vouchersText("vouchers.selectUsdAsThe"));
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
