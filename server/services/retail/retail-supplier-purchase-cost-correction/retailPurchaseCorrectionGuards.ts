import Decimal from "decimal.js";

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error("Original Retail purchase correction refused: " + message);
}

export const money = (value: unknown) => new Decimal(String(value ?? 0));
export const cents = (value: Decimal) => value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
export const id = (value: unknown) => Number(value);
