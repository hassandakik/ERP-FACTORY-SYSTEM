import { toMoney, type MoneyDecimal } from "../../../lib/money";
import { round2 } from "./netPositionPartiesHelpers";

/** An ERP employee's payroll balance: the engine's value, or the stored employee balance when not canonical. */
export function erpPayrollBalance(
  canonicalErpPayroll: boolean | undefined,
  value: InstanceType<typeof MoneyDecimal>,
  types: ReadonlyMap<number, { currentBalance: string | null }>,
  partyId: number | null | undefined
): number {
  if (canonicalErpPayroll) return round2(value.negated().toNumber());
  return round2(toMoney((partyId == null ? undefined : types.get(partyId))?.currentBalance).toNumber());
}
