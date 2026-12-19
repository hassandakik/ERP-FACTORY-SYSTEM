import Decimal from "decimal.js";
import { ACCOUNTING_CURRENCY_CODES } from "@shared/currencyCatalog";

export interface StockTransferCharge {
  id: string;
  description: string;
  debitAccountId: string;
  creditAccountId: string;
  amount: string;
  currency: string;
  fxRateToUsd: string;
}

export const TRANSFER_CHARGE_CURRENCIES = [...ACCOUNTING_CURRENCY_CODES, "LBP"] as const;

const ChargeDecimal = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export function isTransferBaleUnit(unit: string) {
  return /^(BL|BLS|BAL|BALE|BALES)$/i.test(unit.trim());
}

const acceptedCurrencies: ReadonlySet<string> = new Set(TRANSFER_CHARGE_CURRENCIES);

function chargeAmountCents(charge: StockTransferCharge): number | null {
  if (!acceptedCurrencies.has(charge.currency)) return null;
  try {
    const amount = new ChargeDecimal(charge.amount);
    const rate = new ChargeDecimal(charge.currency === "USD" ? "1" : charge.fxRateToUsd);
    if (!amount.isFinite() || !amount.gt(0) || !rate.isFinite() || !rate.gt(0)) return null;
    const cents = amount.mul(rate).mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
    return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
  } catch {
    return null;
  }
}

export function chargeAmountUsd(charge: StockTransferCharge): number | null {
  const cents = chargeAmountCents(charge);
  return cents === null ? null : cents / 100;
}

export function previewTransferCharges(charges: readonly StockTransferCharge[], quantity: number) {
  const amounts = charges.map(chargeAmountCents);
  const totalCents = amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0);
  const totalUsd =
    amounts.some((amount) => amount === null) || !Number.isSafeInteger(totalCents) ? null : totalCents / 100;
  return {
    totalUsd,
    perBale: totalUsd !== null && quantity > 0 && Number.isFinite(quantity) ? totalUsd / quantity : null,
  };
}
