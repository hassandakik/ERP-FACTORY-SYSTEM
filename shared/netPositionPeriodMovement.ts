import Decimal from "decimal.js";

export interface PositionMovementAccount {
  id?: number;
  bankAccountId?: number;
  partyKind?: string;
  partyId?: number | null;
  code: string;
  name: string;
  category: string;
  value: number;
}

const money = (value: Decimal.Value) => new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
export const differencePositionMoney = (closing: number, opening: number) => money(new Decimal(closing).minus(opening));

/** Stable account identity, including parties that have no ledger id.
 * Aggregate repeats instead of silently discarding a matching opening row. */
export function differencePositionAccounts<T extends PositionMovementAccount>(closing: readonly T[], opening: readonly T[]): T[] {
  const key = (row: T) => {
    const identity = row.partyKind && row.partyId != null
      ? [row.partyKind, row.partyId]
      : row.bankAccountId != null ? ["bank", row.bankAccountId]
      : row.id != null ? ["ledger", row.id]
      : ["computed", row.code, row.name];
    return JSON.stringify([...identity, row.category]);
  };
  const values = new Map<string, { row: T; value: Decimal }>();
  for (const [rows, sign] of [[closing, 1], [opening, -1]] as const) {
    for (const row of rows) {
      const k = key(row);
      const old = values.get(k);
      values.set(k, { row: old?.row ?? row, value: (old?.value ?? new Decimal(0)).plus(new Decimal(row.value).times(sign)) });
    }
  }
  return [...values.values()].map(({ row, value }) => ({ ...row, value: money(value) })).filter(row => row.value !== 0);
}

export function precedingPositionDay(day: string): string {
  const date = new Date(day + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day)
    throw new Error("Invalid Net Position date");
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}
