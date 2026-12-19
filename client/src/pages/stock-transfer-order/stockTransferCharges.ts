export interface StockTransferCharge {
  id: string;
  description: string;
  debitAccountId: string;
  creditAccountId: string;
  amount: string;
  currency: string;
  fxRateToUsd: string;
}

export const TRANSFER_CHARGE_CURRENCIES = ["USD", "CDF", "XOF", "XAF", "ZMW", "EUR", "LBP", "GBP", "AED", "AUD"] as const;

export function chargeAmountUsd(charge: StockTransferCharge): number | null {
  const amount = Number(charge.amount);
  const rate = charge.currency === "USD" ? 1 : Number(charge.fxRateToUsd);
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(rate) || rate <= 0) return null;
  const cents = Math.round(amount * rate * 100);
  return Number.isSafeInteger(cents) && cents > 0 ? cents / 100 : null;
}

export function previewTransferCharges(charges: readonly StockTransferCharge[], quantity: number) {
  const amounts = charges.map(chargeAmountUsd);
  const totalCents = amounts.reduce<number>((sum, amount) => sum + Math.round((amount ?? 0) * 100), 0);
  const totalUsd = amounts.some((amount) => amount === null) || !Number.isSafeInteger(totalCents)
    ? null
    : totalCents / 100;
  return {
    totalUsd,
    perBale: totalUsd !== null && quantity > 0 && Number.isFinite(quantity) ? totalUsd / quantity : null,
  };
}
