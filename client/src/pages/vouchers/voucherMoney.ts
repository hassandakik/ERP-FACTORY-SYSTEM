// The money of a voucher form. A line's amount stays in the currency it was typed in from
// the box to the request; the server converts it to USD, once, at the voucher's rate.
import { formatNativeMoney } from "@/lib/moneyDisplay";

type Amount = string | number | null | undefined;

export interface VoucherMoney {
  currency: string;
  /** A typed amount, or a sum of them, as money in the voucher's own currency. */
  format: (amount: Amount) => string;
  /** What a typed amount comes to in USD, for comparing with account balances; NaN without a rate. */
  toUsd: (amount: number) => number;
}

/** `rate` is units of the voucher's currency per 1 USD, the rate the voucher posts at. */
export function voucherMoney(currency: string, rate: number | null | undefined): VoucherMoney {
  return {
    currency,
    format: (amount) => formatNativeMoney(amount, currency),
    toUsd: (amount) => {
      if (currency === "USD" || amount === 0) return amount;
      return rate && rate > 0 ? amount / rate : Number.NaN;
    },
  };
}

/** FX agent wallet payments name the payout currency, USD included, on every figure. */
export function walletMoney(currency: "EUR" | "USD"): VoucherMoney {
  return { ...voucherMoney(currency, null), format: (amount) => `${currency} ${(Number(amount) || 0).toFixed(2)}` };
}

interface SavedEntry {
  debitAmount?: Amount;
  creditAmount?: Amount;
  transactionCurrency?: string | null;
  transactionDebitAmount?: Amount;
  transactionCreditAmount?: Amount;
}

interface SavedVoucher {
  currency?: string | null;
  exchangeRate?: Amount;
}

/**
 * A saved line's amount as it was typed. Lines keep their USD value in debit/creditAmount and
 * the typed amount in the transaction columns; CFA lines saved before those columns existed
 * have only the USD value, which the voucher's own rate turns back into CFA.
 */
export function typedAmount(entry: SavedEntry, side: "debit" | "credit", voucher: SavedVoucher): string {
  const base = (side === "debit" ? entry.debitAmount : entry.creditAmount) ?? "0";
  const native = (side === "debit" ? entry.transactionDebitAmount : entry.transactionCreditAmount) ?? "0";
  if (voucher.currency === "ZMW" || voucher.currency === "EUR") return String(native);
  if (voucher.currency !== "CFA") return String(base);
  if (entry.transactionCurrency === "CFA") return String(native);
  const rate = Number(voucher.exchangeRate);
  return rate > 0 ? String(Number((Number(base) * rate).toFixed(2))) : String(base);
}

/** The engine's own rounding line of a foreign-currency voucher: USD only, never typed by anyone. */
export function isRoundingEntry(entry: { transactionCurrency?: string | null; narration?: string | null }): boolean {
  return entry.transactionCurrency === "USD" && entry.narration === "Base currency rounding difference";
}

/** The lines someone typed. */
export function typedEntries<T extends { transactionCurrency?: string | null; narration?: string | null }>(
  voucher: SavedVoucher,
  entries: T[]
): T[] {
  return voucher.currency === "ZMW" || voucher.currency === "CFA"
    ? entries.filter((entry) => !isRoundingEntry(entry))
    : entries;
}

/** An unsaved draft with the currency its amounts are typed in. */
export function draftWithCurrency<T extends object>(values: T, currency: string) {
  return { ...values, amountCurrency: currency };
}

/**
 * A draft for a form that now posts in `currency`. Its amounts are cleared when they were typed
 * in another one, so 60,000 CFA never comes back as 60,000 USD. Drafts without a currency were
 * kept in USD.
 */
export function draftInCurrency<T extends object>(draft: T, currency: string): Omit<T, "amountCurrency"> {
  const { amountCurrency = "USD", ...values }: T & { amountCurrency?: string; entries?: { amount: string }[] } = draft;
  if (amountCurrency === currency || !values.entries) return values;
  return { ...values, entries: values.entries.map((entry) => ({ ...entry, amount: "" })) };
}

/** What a stored draft holds for the form, or null when nothing usable was stored. */
export function draftData(data: unknown, currency: string): object | null {
  return typeof data === "object" && data !== null ? draftInCurrency(data, currency) : null;
}

/** The export cell naming the currency of the amounts; dollar vouchers have none. */
export function currencyCell(currency: string): { Currency?: string } {
  return currency === "USD" ? {} : { Currency: currency };
}

/**
 * An account's USD balance (debit positive) once a journal's lines are posted: every line on
 * the account counts, so two lines on one account lead to one figure. NaN while they have no rate.
 */
export function balanceAfterLines(
  balance: number,
  lines: readonly { type: string; amount: string }[],
  money: VoucherMoney
): number {
  const after = lines.reduce((sum, line) => {
    const amount = money.toUsd(parseFloat(line.amount) || 0);
    return line.type === "DR" ? sum + amount : sum - amount;
  }, balance);
  return Math.round(after * 100) / 100;
}
