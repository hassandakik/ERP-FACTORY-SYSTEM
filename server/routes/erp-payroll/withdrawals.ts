import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import {
  payrollPaymentRate,
  payrollPaymentLines,
  payrollPaymentMeta,
} from "../../services/payroll/payrollPaymentCurrency";
import { ZambiaVoucherRateError } from "../../services/accounting/zambia/zambiaVoucherRatePolicy";
/**
 * payrollRoutes: PayrollWithdrawal endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { eq, and } from "drizzle-orm";
import { db } from "../../db";
import { requireAuth, requireNonPOS } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { withdrawEmployeeInput } from "./payrollWriteSchemas";
import { syncEmployeeBalancesFromEntries } from "../helpers/_helpers";
import { bankAccounts, employees, ledgerAccounts } from "@shared/schema";
import {
  erpRequestSourceId,
  pairLines,
  postErpVoucherTx,
  sessionPostingActor,
} from "../../services/accounting/erp-voucher-posting/erpVoucherPosting";
import { parseMoneyInput } from "../../lib/money";

/** Dr the employee / Cr the cash ledger or bank account, in the payment currency. */
function withdrawalLines(input: {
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

export function registerPayrollWithdrawalRoutes(app: Express) {
  // Payroll - Employee Withdrawal
  app.post(
    "/api/payroll/withdraw-employee",
    requireAuth,
    requireNonPOS,
    validateRequest(withdrawEmployeeInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) {
          return sendNoCompanySelected(res);
        }

        const { employeeId, amount, paymentAccountType, paymentAccountId, bankAccountId, date, notes } = req.body;

        // Support both old (bankAccountId) and new (paymentAccountType/paymentAccountId) parameters
        const accountType = paymentAccountType || "bank";
        const accountId = paymentAccountId || bankAccountId;
        const hasEmployeeAmountPaymentAccount = () => !employeeId || !amount || !accountId || !date;
        if (hasEmployeeAmountPaymentAccount()) {
          return res.status(400).json({
            message: "Employee, amount, payment account, and date are required",
          });
        }

        const withdrawalAmount = parseMoneyInput(amount)?.toDecimalPlaces(2) ?? null;
        if (!withdrawalAmount || withdrawalAmount.lte(0)) {
          return res.status(400).json({ message: "Amount must be a positive number" });
        }

        const fxRate = await payrollPaymentRate(companyId, date, req.body.currency, req.body.exchangeRate);

        // Get employee
        const [employee] = await db
          .select()
          .from(employees)
          .where(and(eq(employees.id, employeeId), eq(employees.companyId, companyId)));
        if (!employee) {
          return res.status(404).json({ message: "Employee not found" });
        }

        // The credited cash or bank account must belong to this company.
        if (accountType === "cash") {
          const [cash] = await db
            .select({ id: ledgerAccounts.id })
            .from(ledgerAccounts)
            .where(and(eq(ledgerAccounts.id, Number(accountId)), eq(ledgerAccounts.companyId, companyId)));
          if (!cash) return res.status(404).json({ message: "Cash account not found" });
        } else {
          const [bank] = await db
            .select({ id: bankAccounts.id })
            .from(bankAccounts)
            .where(and(eq(bankAccounts.id, Number(accountId)), eq(bankAccounts.companyId, companyId)));
          if (!bank) return res.status(404).json({ message: "Payment account not found" });
        }

        // Phase 22 (B): Dr employee / Cr cash or bank through the central engine
        // (number allocated there; a resent request returns the same voucher).
        const requestSourceId = erpRequestSourceId(req);
        const voucher = await db.transaction(async (tx) => {
          const posted = await postErpVoucherTx(tx, {
            companyId,
            voucherType: "Payment",
            voucherDate: date,
            description: notes || `Salary withdrawal for ${employee.firstName} ${employee.lastName}`,
            ...payrollPaymentMeta(fxRate),
            lines: withdrawalLines({ employeeId: employee.id, accountType, accountId, withdrawalAmount, fxRate }),
            source: { type: "employee-salary-withdrawal", id: `${employee.id}:${requestSourceId}` },
            actor: sessionPostingActor(req, "Salary withdrawal"),
          });
          const { voucher } = posted;
          if (posted.replayed) return voucher;
          // Wave 12: the balance moves in the voucher's transaction.
          await syncEmployeeBalancesFromEntries(
            [
              {
                ledgerAccountId: null,
                employeeId: employee.id,
                debitAmount: fxRate
                  ? (posted.entries.find((entry) => entry.employeeId === employee.id)?.debitAmount ?? "0")
                  : withdrawalAmount.toFixed(2),
                creditAmount: "0",
              },
            ],
            companyId,
            false,
            tx
          );
          return voucher;
        });

        // Get updated employee balance
        const [updatedEmployee] = await db.select().from(employees).where(eq(employees.id, employee.id));
        res.json({
          voucher,
          employee: updatedEmployee || employee,
        });
      } catch (error: unknown) {
        const resolveInstanceofZambiaVoucherRate = () => (error instanceof ZambiaVoucherRateError ? 409 : 500);
        res.status(resolveInstanceofZambiaVoucherRate()).json({ message: getErrorMessage(error) });
      }
    }
  );
}
