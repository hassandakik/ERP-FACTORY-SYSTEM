// Extracted from ./loadingDispatchOrderOverviewData.ts
import { MoneyDecimal, sumMoney } from "../../../../lib/money";

export const txt = (v: unknown) => (v === null || v === undefined ? null : String(v));
export const str = (v: unknown) => String(v ?? "");
export const integer = (v: unknown) => Number(v ?? 0);
export const amt = (v: unknown) => new MoneyDecimal(str(v ?? "0"));
export const amount = (v: unknown) => amt(v).toDecimalPlaces(2).toFixed(2);
export const stamp = (v: unknown) => (v === null || v === undefined ? null : new Date(String(v)).toISOString());
export const moneySum = (items: unknown[]) => sumMoney(items.map(amt)).toDecimalPlaces(2).toFixed(2);
