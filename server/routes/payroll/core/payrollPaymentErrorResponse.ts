import type { Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { financialOperationErrorStatus } from "../../../services/accounting/financialOperationRequest";
import { PayrollServiceError } from "../../../services/payroll/payrollServiceError";

const NOT_FOUND = new Set(["Payroll record not found", "One or more payroll records were not found"]);
const CASH_ACCOUNT_REQUIRED = "cashAccountId is required for non-zero payroll payment";

function refusalStatus(message: string, error: unknown): number {
  if (NOT_FOUND.has(message)) return 404;
  if (message === CASH_ACCOUNT_REQUIRED) return 400;
  return financialOperationErrorStatus(error);
}

/** Answers a failed payroll payment: a payroll refusal as it stands, otherwise 404, 400 or the operation's status. */
export function sendPayrollPaymentError(res: Response, error: unknown) {
  if (error instanceof PayrollServiceError)
    return res.status(error.statusCode).json({ message: error.message, ...error.details });
  const message = getErrorMessage(error);
  return res.status(refusalStatus(message, error)).json({ message });
}
