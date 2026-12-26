interface VoucherPayment {
  id: number;
  transactionCurrency?: string | null;
  baseDebitAmount?: string | number | null;
  baseCreditAmount?: string | number | null;
  currency?: string | null;
  debitAmount?: string | number | null;
  exchangeRate?: string | number | null;
  voucherDate: string;
  voucherNumber: string;
  description?: string | null;
  optional?: boolean | null;
}

export function isVoucherPayment(value: unknown): value is VoucherPayment {
  return (
    typeof value === "object" && value !== null && "id" in value && "voucherDate" in value && "voucherNumber" in value
  );
}

// Mirror the statement ledger. A normalized debit already has its posted USD base.
export function voucherValue(payment: VoucherPayment) {
  if (payment.transactionCurrency && payment.baseDebitAmount != null && payment.baseCreditAmount != null) {
    return { payment, currency: payment.transactionCurrency, usdAmount: Number(payment.baseDebitAmount) };
  }
  const currency = payment.currency || "USD";
  const debit = Number(payment.debitAmount ?? 0);
  const rate = Number(payment.exchangeRate);
  const resolved = Number.isFinite(rate) && rate > 0 && rate !== 1;
  const usdAmount = currency === "USD" ? debit : resolved ? debit * rate : null;
  return { payment, currency, usdAmount };
}

/** Decimals for a USD-per-unit quote: enough for very small quotes. */
function usdRateDigits(rate: number) {
  return rate < 0.001 ? 8 : 4;
}

export interface PaymentFormatters {
  /** Amount text for a USD value. */
  format: (value: string) => string;
  /** USD money text for a rate with exactly `fractionDigits` decimals (client/src/lib/format formatMoney). */
  formatUsdRate: (rate: number, fractionDigits: number) => string;
  /** The words around the amounts; English unless the screen passes its own language. */
  labels?: PaymentLabels;
}

interface PaymentLabels {
  rateUnavailable: (currency: string) => string;
  usdUnresolved: () => string;
  systemRate: (parts: { ref: string; value: string; quote: string }) => string;
}

const ENGLISH_LABELS: PaymentLabels = {
  rateUnavailable: (currency) => `unavailable (${currency})`,
  usdUnresolved: () => "USD unresolved",
  systemRate: ({ ref, value, quote }) => `${ref} (${value} · System rate ${quote})`,
};

export function paymentDisplay(
  filterRef: string,
  currency: string,
  usdAmount: number | null,
  rates: ReadonlyMap<string, number>,
  { format, formatUsdRate, labels = ENGLISH_LABELS }: PaymentFormatters
) {
  const amount = usdAmount == null ? "—" : format(String(usdAmount));
  if (currency === "USD") return { filterRef, ref: filterRef, amount };
  const rate = rates.get(currency);
  const quote = rate ? `${formatUsdRate(rate, usdRateDigits(rate))}/${currency}` : labels.rateUnavailable(currency);
  const value = usdAmount == null ? labels.usdUnresolved() : `USD ${amount}`;
  return {
    filterRef,
    ref: labels.systemRate({ ref: filterRef, value, quote }),
    amount,
  };
}
