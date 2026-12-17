import { and, desc, eq, inArray, isNull, lte } from "drizzle-orm";
import {
  accountingPostingRequests,
  employeeGroupMembers,
  employeeGroups,
  employees,
  exchangeRates,
  ledgerAccounts,
  vouchers,
} from "@shared/schema";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { currentAuditActor, runWithAuditReason } from "../audit/auditActorContext";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { runInCompanyPostingScope } from "../accounting/scheduledPostingScope";
import { syncEmployeeBalancesFromEntries } from "../../routes/helpers/_helpers";
import { createLedgerAccountTx } from "../../routes/ledger/ledgerAccountCreate";
import { toMoney } from "../../lib/money";
import type { MonthlyPayrollCalculation } from "./monthlySalaryCalculation";

export type MonthlyPayrollPostingResult = {
  companyId: number;
  payrollMonth: string;
  status: "posted" | "already-posted" | "held" | "no-employees" | "previous-posting-retired" | "failed";
  voucherId?: number;
  employeeCount: number;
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
 * The salary engine deliberately refuses partial company payrolls. Until every
 * eligible ERP Employee has a valid, unambiguous salary, the company receives
 * no payroll voucher. Factory Workers are not part of this ERP Employee flow.
 */
export async function postCompanyMonthlyPayroll(
  calculation: MonthlyPayrollCalculation
): Promise<MonthlyPayrollPostingResult> {
  const { companyId, payrollMonth, payrollDate, rows } = calculation;
  const totalSalary = calculation.totalBaseSalary;
  if (calculation.held.length > 0) {
    return {
      companyId,
      payrollMonth,
      status: "held",
      employeeCount: rows.length,
      totalSalary,
      heldReasons: heldReasonCounts(calculation),
    };
  }
  if (rows.length === 0) {
    return { companyId, payrollMonth, status: "no-employees", employeeCount: 0, totalSalary: "0.00" };
  }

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
                  totalSalary,
                } satisfies MonthlyPayrollPostingResult;
              }

              // Lock the complete eligible employee set and compare it with the
              // calculation snapshot before any ledger account or voucher write.
              const lockedEmployees = await tx
                .select({
                  id: employees.id,
                  companyId: employees.companyId,
                  code: employees.code,
                  firstName: employees.firstName,
                  lastName: employees.lastName,
                  joinDate: employees.joinDate,
                  employeeType: employees.employeeType,
                  monthlySalary: employees.monthlySalary,
                  monthlySalaryZmw: employees.monthlySalaryZmw,
                  active: employees.active,
                  deletedAt: employees.deletedAt,
                })
                .from(employees)
                .where(
                  and(
                    eq(employees.companyId, companyId),
                    eq(employees.employeeType, "Employee"),
                    eq(employees.active, true),
                    isNull(employees.deletedAt),
                    lte(employees.joinDate, payrollDate)
                  )
                )
                .orderBy(employees.id)
                .for("update");

              if (lockedEmployees.length !== calculation.totalEmployees || lockedEmployees.length !== rows.length) {
                throw new Error("Eligible employee roster changed after payroll calculation; retry the next scheduler tick.");
              }

              const calculatedByEmployee = new Map(rows.map((row) => [row.employeeId, row]));
              for (const employee of lockedEmployees) {
                const row = calculatedByEmployee.get(employee.id);
                if (!row || employee.code !== row.employeeCode || employee.employeeType !== "Employee" || !employee.active || employee.deletedAt) {
                  throw new Error("Employee eligibility changed after payroll calculation; no payroll was posted.");
                }
                if (row.salaryCurrency === "ZMW") {
                  if (
                    employee.monthlySalaryZmw == null ||
                    !toMoney(employee.monthlySalaryZmw).eq(row.nativeSalaryZmw ?? "0")
                  ) {
                    throw new Error(`Native salary changed for ${row.employeeName}; no payroll was posted.`);
                  }
                } else if (!toMoney(employee.monthlySalary).eq(row.baseSalary)) {
                  throw new Error(`Monthly salary changed for ${row.employeeName}; no payroll was posted.`);
                }
              }

              const employeeIds = rows.map((row) => row.employeeId);
              const currentGroupRows = await tx
                .select({
                  employeeId: employeeGroupMembers.employeeId,
                  groupName: employeeGroups.name,
                })
                .from(employeeGroupMembers)
                .innerJoin(employeeGroups, eq(employeeGroupMembers.employeeGroupId, employeeGroups.id))
                .where(
                  and(
                    eq(employeeGroups.companyId, companyId),
                    eq(employeeGroups.active, true),
                    inArray(employeeGroupMembers.employeeId, employeeIds)
                  )
                );
              const groupsByEmployee = new Map<number, Set<string>>();
              for (const group of currentGroupRows) {
                if (!group.groupName.trim()) continue;
                const set = groupsByEmployee.get(group.employeeId) ?? new Set<string>();
                set.add(group.groupName.trim());
                groupsByEmployee.set(group.employeeId, set);
              }
              for (const row of rows) {
                const names = [...(groupsByEmployee.get(row.employeeId) ?? new Set<string>())].sort();
                const currentGroupName = names.length === 0 ? null : names.length === 1 ? names[0] : "__multiple__";
                if (currentGroupName !== row.groupName) {
                  throw new Error(`Employee group changed for ${row.employeeName}; no payroll was posted.`);
                }
              }

              const nativeRows = rows.filter((row) => row.salaryCurrency === "ZMW");
              if (nativeRows.length > 0) {
                const [approvedRate] = await tx
                  .select({ rate: exchangeRates.rate })
                  .from(exchangeRates)
                  .where(
                    and(
                      eq(exchangeRates.companyId, companyId),
                      eq(exchangeRates.fromCurrency, "USD"),
                      eq(exchangeRates.toCurrency, "ZMW"),
                      lte(exchangeRates.effectiveDate, payrollDate)
                    )
                  )
                  .orderBy(desc(exchangeRates.effectiveDate))
                  .limit(1);
                if (!approvedRate || nativeRows.some((row) => !toMoney(row.salaryExchangeRate).eq(approvedRate.rate))) {
                  throw new Error("The approved USD/ZMW rate changed after payroll calculation; no payroll was posted.");
                }
              }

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

                if (existingAccount) {
                  if (
                    existingAccount.deletedAt != null ||
                    !existingAccount.active ||
                    existingAccount.isHidden ||
                    existingAccount.accountType !== "Expense"
                  ) {
                    throw new Error(
                      `Salary expense account ${row.salaryExpenseAccountCode} is deleted, inactive, hidden or not an Expense account.`
                    );
                  }
                  accountIdsByCode.set(row.salaryExpenseAccountCode, existingAccount.id);
                  continue;
                }

                const created = await createLedgerAccountTx(
                  tx,
                  {
                    companyId,
                    code: row.salaryExpenseAccountCode,
                    name: row.salaryExpenseAccountName,
                    accountType: "Expense",
                    openingBalance: "0",
                    openingBalanceSide: "Dr",
                    active: true,
                  },
                  actor
                );
                accountIdsByCode.set(row.salaryExpenseAccountCode, created.id);
              }

              const expenseTotals = new Map<string, { name: string; amount: ReturnType<typeof toMoney> }>();
              for (const row of rows) {
                const current = expenseTotals.get(row.salaryExpenseAccountCode);
                const amount = toMoney(row.baseSalary);
                expenseTotals.set(row.salaryExpenseAccountCode, {
                  name: row.salaryExpenseAccountName,
                  amount: (current?.amount ?? toMoney(0)).plus(amount),
                });
              }

              const lines = [
                ...[...expenseTotals.entries()].map(([code, group]) => ({
                  ledgerAccountId: accountIdsByCode.get(code),
                  debit: group.amount,
                  narration: `Salary expense - ${group.name} - ${payrollMonth}`,
                })),
                ...rows.map((row) => ({
                  employeeId: row.employeeId,
                  credit: toMoney(row.baseSalary),
                  narration: `Monthly salary - ${row.employeeName} - ${payrollMonth}`,
                })),
              ];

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

/** Posting stays disabled unless production explicitly opts in during Phase 5. */
export function automaticMonthlyPayrollPostingEnabled(value: string | undefined): boolean {
  return value === "true";
}
