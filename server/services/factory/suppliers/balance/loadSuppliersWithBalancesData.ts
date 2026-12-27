import { MoneyDecimal, toMoney } from "../../../../lib/money";
import type Decimal from "decimal.js";
import { isSupplierPaidFreight } from "../../../../routes/factory/suppliers/balance/_helpers";
import type { FactorySupplierLedgerView } from "./factorySupplierLedger";

// Balances are summed as exact decimals (server/lib/money.ts) and only turned
// into numbers or fixed-point strings when the response is built.
export type MoneyBucket = Record<string, Decimal>;

export const ZERO = new MoneyDecimal(0);

export const addTo = (bucket: MoneyBucket, key: string, amount: Decimal) => {
  bucket[key] = (bucket[key] ?? ZERO).plus(amount);
};

type ContainerAmounts = {
  actualReceivedKg: string | null;
  totalKg: string | null;
  ratePerKg: string | null;
  freight: string | null;
};

/** Received (else declared) kg × rate, plus freight when the supplier pays it. */
export const receivedValue = (c: ContainerAmounts & Record<string, unknown>) =>
  toMoney(c.actualReceivedKg || c.totalKg)
    .times(toMoney(c.ratePerKg))
    .plus(isSupplierPaidFreight(c) ? toMoney(c.freight) : ZERO);

/** What the suppliers are still owed per currency, with the rate of the booked USD amounts; USD comes last. */
export function outstandingByCurrency(supplierIds: number[], ledgerViews: Map<number, FactorySupplierLedgerView>) {
  const native: MoneyBucket = {};
  const usd: MoneyBucket = {};
  for (const id of supplierIds) {
    for (const bucket of ledgerViews.get(id)?.nativeBalances ?? []) {
      if (!toMoney(bucket.balance).gt(0)) continue;
      addTo(native, bucket.currencyCode, toMoney(bucket.balance));
      addTo(usd, bucket.currencyCode, toMoney(bucket.usdBalance));
    }
  }
  return Object.entries(native)
    .filter(([, balance]) => balance.gt(0.001))
    .map(([currencyCode, balance]) => ({
      currencyCode,
      balance: balance.toNumber(),
      fxRateToUsd: currencyCode === "USD" ? 1 : (usd[currencyCode] ?? ZERO).dividedBy(balance).toNumber(),
    }))
    .sort((a, _b) => (a.currencyCode === "USD" ? 1 : -1));
}
