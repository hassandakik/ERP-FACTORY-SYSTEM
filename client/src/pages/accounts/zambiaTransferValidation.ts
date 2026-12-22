export type Currency = "USD" | "ZMW";
type CashAccount = {
  accountKind: "ledger" | "bank";
  id: number;
  name: string;
  code: string;
  nativeBalancesByCurrency: Record<string, string>;
  totalsProvisional: boolean;
};
export type CashSummary = { accounts: CashAccount[]; currentZmwPerUsd: string | null };
export type RateRow = { rate: string } | null;

export const keyForAccount = (account: CashAccount) => account.accountKind + ":" + account.id;

function quoteAmount(amount: string, fromCurrency: Currency, historicalRate: RateRow | undefined) {
  const rate = Number(historicalRate?.rate);
  const numberAmount = Number(amount);
  const validAmount = /^\d{1,12}(?:\.\d{1,2})?$/.test(amount) && numberAmount > 0;
  const toAmount =
    validAmount && Number.isFinite(rate) && rate > 0
      ? (fromCurrency === "USD" ? numberAmount * rate : numberAmount / rate).toFixed(2)
      : null;
  return { numberAmount, validAmount, rate, toAmount };
}

interface TransferInput {
  accounts: CashAccount[];
  source: string;
  destination: string;
  amount: string;
  fromCurrency: Currency;
  historicalRate: RateRow | undefined;
  rateLoading: boolean;
  transferDate: string;
  daily: { today: string } | undefined;
  canPost: boolean;
  enabled: boolean;
}

export function validateZambiaTransfer(input: TransferInput) {
  const { accounts, source, destination, amount, fromCurrency, historicalRate, rateLoading } = input;
  const fromAccount = accounts.find((account) => keyForAccount(account) === source);
  const toAccount = accounts.find((account) => keyForAccount(account) === destination);
  const { numberAmount, validAmount, rate, toAmount } = quoteAmount(amount, fromCurrency, historicalRate);
  const available = fromAccount ? Number(fromAccount.nativeBalancesByCurrency[fromCurrency] ?? "0") : 0;
  const valid =
    canPostOnDate(input) &&
    source !== destination &&
    !!fromAccount &&
    !!toAccount &&
    validAmount &&
    hasConfirmedQuote(rateLoading, rate, toAmount) &&
    !fromAccount.totalsProvisional &&
    available >= numberAmount;
  return { fromAccount, toAccount, numberAmount, validAmount, toAmount, available, valid };
}

function canPostOnDate({ canPost, enabled, transferDate, daily }: TransferInput) {
  return canPost && enabled && !!transferDate && (!daily?.today || transferDate <= daily.today);
}

function hasConfirmedQuote(loading: boolean, rate: number, amount: string | null) {
  return !loading && Number.isFinite(rate) && rate > 0 && !!amount && Number(amount) > 0;
}
