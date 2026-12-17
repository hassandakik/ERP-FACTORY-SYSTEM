import { and, eq, inArray, isNull, lte } from "drizzle-orm";
import { companies, employeeGroupMembers, employeeGroups, employees } from "@shared/schema";
import { db } from "../../db";
import { logger } from "../../lib/logger";
import { getExchangeRateForDate } from "../../storage/accounting/exchange-rates";
import { assertApprovedZmwVoucherRate, ZambiaVoucherRateError } from "../accounting/zambia/zambiaVoucherRatePolicy";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import {
  calculateMonthlySalaryRows,
  payrollPeriodEnd,
  type EmployeeSalaryRecord,
  type MonthlyPayrollCalculation,
} from "./monthlySalaryCalculation";

type EmployeeGroupRow = { employeeId: number; groupId: number; groupName: string };

function groupMembershipsByEmployee(rows: EmployeeGroupRow[]): Map<number, string[]> {
  const groups = new Map<number, Map<number, string>>();
  for (const row of rows) {
    const name = row.groupName.trim();
    if (!name) continue;
    const current = groups.get(row.employeeId) ?? new Map<number, string>();
    current.set(row.groupId, name);
    groups.set(row.employeeId, current);
  }
  return new Map([...groups].map(([employeeId, memberships]) => [employeeId, [...memberships.values()].sort()]));
}

/** Read and calculate one company under its tenant scope; no records are written. */
export async function calculateCompanyMonthlyPayroll(
  companyId: number,
  payrollMonth: string
): Promise<MonthlyPayrollCalculation> {
  const payrollDate = payrollPeriodEnd(payrollMonth);
  return runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(companyId), async () => {
    const [company] = await db
      .select({ id: companies.id })
      .from(companies)
      .where(and(eq(companies.id, companyId), eq(companies.active, true), eq(companies.companyType, "erp")))
      .limit(1);
    if (!company) throw new Error("Automatic monthly payroll only supports active ERP companies.");

    const employeeRows: EmployeeSalaryRecord[] = await db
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
      .orderBy(employees.id);

    const employeeIds = employeeRows.map((employee) => employee.id);
    const groupRows = employeeIds.length
      ? await db
          .select({ employeeId: employeeGroupMembers.employeeId, groupId: employeeGroups.id, groupName: employeeGroups.name })
          .from(employeeGroupMembers)
          .innerJoin(employeeGroups, eq(employeeGroupMembers.employeeGroupId, employeeGroups.id))
          .where(
            and(
              eq(employeeGroups.companyId, companyId),
              eq(employeeGroups.groupType, "Employee"),
              eq(employeeGroups.active, true),
              inArray(employeeGroupMembers.employeeId, employeeIds)
            )
          )
      : [];
    const groups = groupMembershipsByEmployee(groupRows);

    const hasNativeSalaries = employeeRows.some((employee) => employee.monthlySalaryZmw != null);
    let approvedZmwRate: string | null = null;
    if (hasNativeSalaries) {
      const recorded = await getExchangeRateForDate(companyId, "USD", "ZMW", payrollDate);
      if (recorded) {
        try {
          approvedZmwRate =
            (await assertApprovedZmwVoucherRate(companyId, payrollDate, "ZMW", String(recorded.rate))) ?? null;
        } catch (error) {
          if (!(error instanceof ZambiaVoucherRateError)) throw error;
        }
      }
    }

    return calculateMonthlySalaryRows({
      companyId,
      payrollMonth,
      employees: employeeRows,
      activeGroupsByEmployee: groups,
      approvedZmwRate,
    });
  });
}

/** Calculate each due company independently; one company's failure never stops the others. */
export async function calculateMonthEndPayrollCandidates(
  candidates: Array<{ companyId: number; payrollMonth: string }>
): Promise<{ calculations: MonthlyPayrollCalculation[]; failedCompanyIds: number[] }> {
  const calculations: MonthlyPayrollCalculation[] = [];
  const failedCompanyIds: number[] = [];
  for (const candidate of candidates) {
    try {
      calculations.push(await calculateCompanyMonthlyPayroll(candidate.companyId, candidate.payrollMonth));
    } catch (error: unknown) {
      failedCompanyIds.push(candidate.companyId);
      logger.error("Monthly payroll calculation failed for company", {
        module: "scheduler",
        action: "automaticMonthlyPayroll",
        companyId: candidate.companyId,
        payrollMonth: candidate.payrollMonth,
        error,
      });
    }
  }
  return { calculations, failedCompanyIds };
}
