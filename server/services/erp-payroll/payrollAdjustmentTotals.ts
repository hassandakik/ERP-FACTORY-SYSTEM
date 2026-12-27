import { payrollPaymentRate } from "../payroll/payrollPaymentCurrency";
import { sumMoney } from "../../lib/money";
import { postableAdjustments } from "./postableAdjustments";

type PostableAdjustment = Awaited<ReturnType<typeof postableAdjustments>>[number];
type PaymentRate = Awaited<ReturnType<typeof payrollPaymentRate>>;

/** Total withdrawn, in the payment currency when a rate applies, to cents. */
export function withdrawalTotal(validWithdrawals: PostableAdjustment[], fxRate: PaymentRate): number {
  return sumMoney(validWithdrawals.map((w) => (fxRate ? w.amount.div(fxRate) : w.amount)))
    .toDecimalPlaces(2)
    .toNumber();
}

/** Per-employee withdrawal rows of the response, in the payment currency when a rate applies. */
export function withdrawalResults(validWithdrawals: PostableAdjustment[], fxRate: PaymentRate) {
  return validWithdrawals.map((withdrawal) => ({
    employeeId: withdrawal.employee.id,
    name: `${withdrawal.employee.firstName} ${withdrawal.employee.lastName}`,
    amount: fxRate ? withdrawal.amount.div(fxRate).toDecimalPlaces(2).toNumber() : withdrawal.amount.toNumber(),
  }));
}
