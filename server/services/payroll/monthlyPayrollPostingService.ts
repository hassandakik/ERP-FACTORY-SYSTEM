import { and, eq } from "drizzle-orm";
import {
  accountingPostingRequests,
  ledgerAccounts,
  vouchers,
} from "@shared/schema";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { currentAuditActor, runWithAuditReason } from "../audit/auditActorContext";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { runInCompanyPostingScope } from "../accounting/scheduledPostingScope";
import { syncEmployeeBalancesFromEntries } from "../../routes/helpers/_helpers";
import type { MonthlyPayrollCalculation } from "./monthlySalaryCalculation";
import { buildMonthlyPayrollVoucherLines, isSalaryExpenseAccountType } from "./monthlyPayrollPostingHelpers";
import { assertMonthlyPayrollSnapshotUnchangedTx } from "./monthlyPayrollPostingGuards";

export type MonthlyPayrollPostingResult = {
  companyId: number;
  payrollMonth: string;
  status: "posted" | "already-posted" | "held" | "no-employees" | "previous-posting-retired" | "failed";
  voucherId?: number;
  employeeCount: number;
  skippedEmployeeCount?: number;
  totalSalary: string;
  heldReasons?: Record<string, number>;
  error?: string;
};

function heldReasonCounts(calculation: MonthlyPayrollCalculation): Record<string, number> {
  return calculation.held.reduce<Record<string, number>>((counts, item) => {
    counts[item.reason] = (counts[item.reason] ?? 0) + 1;
    return counts;
  }, {});
}

/**
 * Employees without a configured positive salary are intentionally excluded.
 * Remaining employees are posted together; ambiguous or invalid payroll inputs
 * still hold the company batch. Factory Workers are not part of this flow.
 */
export async function postCompanyMonthlyPayroll(
  calculation: MonthlyPayrollCalculation
): Promise<MonthlyPayrollPostingResult> {
  const { companyId, payrollMonth, payrollDate, rows } = calculation;
  const totalSalary = calculation.totalBaseSalary;
  return runInCompanyPostingScope(
    companyId,
    async () => {
      try {
        return await runWithAuditReason(
          `Automatic monthly payroll ${payrollMonth}; salary expense debit and employee balance credit`,
          async () =>
            db.transaction(async (tx) => {
              const sourceType = "automatic-monthly-payroll";
              const sourceId = payrollMonth;
              const [existingRequest] = await tx
                .select({ voucherId: accountingPostingRequests.voucherId })
                .from(accountingPostingRequests)
                .where(
                  and(
                    eq(accountingPostingRequests.companyId, companyId),
                    eq(accountingPostingRequests.sourceType, sourceType),
                    eq(accountingPostingRequests.sourceId, sourceId)
                  )
                )
                .limit(1);

              if (existingRequest) {
                const [existingVoucher] = await tx
                  .select({ id: vouchers.id, deletedAt: vouchers.deletedAt })
                  .from(vouchers)
                  .where(and(eq(vouchers.id, existingRequest.voucherId), eq(vouchers.companyId, companyId)))
                  .limit(1);
                return {
                  companyId,
                  payrollMonth,
                  status: existingVoucher && existingVoucher.deletedAt == null ? "already-posted" : "previous-posting-retired",
                  voucherId: existingRequest.voucherId,
                  employeeCount: rows.length,
                  skippedEmployeeCount: calculation.skippedEmployees,
                  totalSalary,
                } satisfies MonthlyPayrollPostingResult;
              }

              if (calculation.held.length > 0) {
                return {
                  companyId,
                  payrollMonth,
                  status: "held",
                  employeeCount: rows.length,
                  skippedEmployeeCount: calculation.skippedEmployees,
                  totalSalary,
                  heldReasons: heldReasonCounts(calculation),
                } satisfies MonthlyPayrollPostingResult;
              }
              if (rows.length === 0) {
                return {
                  companyId,
                  payrollMonth,
                  status: "no-employees",
                  employeeCount: 0,
                  skippedEmployeeCount: calculation.skippedEmployees,
                  totalSalary: "0.00",
                } satisfies MonthlyPayrollPostingResult;
              }

              await assertMonthlyPayrollSnapshotUnchangedTx(tx, calculation);

              const actor = currentAuditActor();
              const accountIdsByCode = new Map<string, number>();
              for (const row of rows) {
                if (accountIdsByCode.has(row.salaryExpenseAccountCode)) continue;
                const [existingAccount] = await tx
                  .select()
                  .from(ledgerAccounts)
                  .where(
                    and(
                      eq(ledgerAccounts.companyId, companyId),
                      eq(ledgerAccounts.code, row.salaryExpenseAccountCode)
                    )
                  )
                  .limit(1);

                if (!existingAccount) {
                  await tx
                    .insert(ledgerAccounts)
                    .values({
                      companyId,
                      code: row.salaryExpenseAccountCode,
                      name: row.salaryExpenseAccountName,
                      accountType: "Expense",
                      openingBalance: "0",
                      openingBalanceSide: "Dr",
                      active: true,
                    })
                    .onConflictDoNothing();
                }

                const [salaryAccount] = await tx
                  .select()
                  .from(ledgerAccounts)
                  .where(
                    and(
                      eq(ledgerAccounts.companyId, companyId),
                      eq(ledgerAccounts.code, row.salaryExpenseAccountCode)
                    )
                  )
                  .limit(1);
                const hasSalaryExpenseAccountSalary = () => !salaryAccount ||
                  salaryAccount.deletedAt != null ||
                  !salaryAccount.active ||
                  salaryAccount.isHidden ||
                  !isSalaryExpenseAccountType(salaryAccount.accountType);
                if (hasSalaryExpenseAccountSalary()) {
                  throw new Error(
                    `Salary expense account ${row.salaryExpenseAccountCode} is missing, deleted, inactive, hidden or not an Expense account.`
                  );
                }
                accountIdsByCode.set(row.salaryExpenseAccountCode, salaryAccount.id);
              }

              const lines = buildMonthlyPayrollVoucherLines(rows, accountIdsByCode).map((line) => ({
                ...line,
                narration: line.narration ? `${line.narration} - ${payrollMonth}` : null,
              }));

              const posted = await postErpVoucherTx(tx, {
                companyId,
                voucherType: "Journal",
                voucherDate: payrollDate,
                description: `Automatic monthly payroll ${payrollMonth} - ${rows.length} employees`,
                sourceModule: "ERP",
                lines,
                source: { type: sourceType, id: sourceId },
                actor: { ...actor, reason: `Automatic monthly payroll ${payrollMonth}` },
              });

              if (!posted.replayed) {
                await syncEmployeeBalancesFromEntries(
                  posted.entries.map((entry) => ({
                    ledgerAccountId: entry.ledgerAccountId ?? null,
                    employeeId: entry.employeeId ?? null,
                    debitAmount: entry.debitAmount,
                    creditAmount: entry.creditAmount,
                  })),
                  companyId,
                  false,
                  tx
                );
              }

              return {
                companyId,
                payrollMonth,
                status: posted.replayed ? "already-posted" : "posted",
                voucherId: posted.voucher.id,
                employeeCount: rows.length,
                skippedEmployeeCount: calculation.skippedEmployees,
                totalSalary,
              } satisfies MonthlyPayrollPostingResult;
            })
        );
      } catch (error: unknown) {
        return {
          companyId,
          payrollMonth,
          status: "failed",
          employeeCount: rows.length,
          skippedEmployeeCount: calculation.skippedEmployees,
          totalSalary,
          error: getErrorMessage(error),
        };
      }
    },
    "automaticMonthlyPayroll"
  );
}

/** Post one calculated payroll per company; each transaction is isolated. */
export async function postMonthEndPayrollCalculations(
  calculations: MonthlyPayrollCalculation[]
): Promise<MonthlyPayrollPostingResult[]> {
  const results: MonthlyPayrollPostingResult[] = [];
  for (const calculation of calculations) {
    results.push(await postCompanyMonthlyPayroll(calculation));
  }
  return results;
}

