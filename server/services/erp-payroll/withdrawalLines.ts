import { payrollPaymentLines } from "../payroll/payrollPaymentCurrency";
import { pairLines } from "../accounting/erp-voucher-posting/erpVoucherPosting";

/** Dr the employee / Cr the cash ledger or bank account, in the payment currency. */
export function withdrawalLines(input: {
  employeeId: number;
  accountType: string;
  accountId: unknown;
  withdrawalAmount: Parameters<typeof pairLines>[2];
  fxRate: Parameters<typeof payrollPaymentLines>[1];
}) {
  const { employeeId, accountType, accountId, withdrawalAmount, fxRate } = input;
  const narration = "Salary withdrawal";
  return payrollPaymentLines(
    pairLines(
      { employeeId },
      accountType === "cash" ? { ledgerAccountId: Number(accountId) } : { bankAccountId: Number(accountId) },
      withdrawalAmount,
      narration
    ),
    fxRate,
    "native"
  );
}
