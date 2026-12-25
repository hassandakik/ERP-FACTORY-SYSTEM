import type Decimal from "decimal.js";
import { toMoney } from "../../lib/money";

/**
 * Whether an adjustment line brought stock in. A Consumption line always takes
 * stock out: some screens save its quantity as a positive number, others as a
 * negative one. Only a mixed document goes by the sign of the quantity.
 */
export function isStockAdjustmentIn(adjustmentType: string | null, quantity: Decimal): boolean {
  if (adjustmentType === "Consumption") return false;
  return adjustmentType === "Production" || quantity.greaterThan(0);
}

/** What an adjustment line changed: positive when stock came in, negative when it went out. */
export function stockAdjustmentChange(line: { adjustmentType: string | null; quantity: string; totalAmount: string }) {
  const quantity = toMoney(line.quantity);
  const sign = isStockAdjustmentIn(line.adjustmentType, quantity) ? 1 : -1;
  return { quantity: quantity.abs().times(sign), value: toMoney(line.totalAmount).abs().times(sign) };
}
