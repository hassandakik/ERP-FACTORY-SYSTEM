import { and, eq, inArray, isNull, lte } from "drizzle-orm";
import { companies, employeeGroupMembers, employeeGroups, employees } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { parseMoneyInput, toMoney } from "../../lib/money";
import { latestQuote } from "../fx/exchangeRateService";
import type { MonthlyPayrollCalculation } from "./monthlySalaryCalculation";

/**
 * Lock and revalidate the full employee, salary, group and historical FX
 * snapshot. A changed roster or payroll input aborts the company's transaction
 * before any ledger account or voucher is written.
 */
export async function assertMonthlyPayrollSnapshotUnchangedTx(
  tx: DbTransaction,
  calculation: MonthlyPayrollCalculation
): Promise<void> {
  const { companyId } = calculation;
  const [company] = await tx
    .select({ id: companies.id })
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.active, true), eq(companies.companyType, "erp")))
    .limit(1);
  if (!company) throw new Error("Automatic monthly payroll only supports active ERP companies.");

  await assertRosterUnchanged(tx, calculation);
  await assertGroupsUnchanged(tx, calculation);
  await assertRatesUnchanged(tx, calculation);
}

async function assertRosterUnchanged(tx: DbTransaction, calculation: MonthlyPayrollCalculation) {
  const { companyId, payrollDate, rows, held, skipped } = calculation;
  const lockedEmployees = await tx
    .select({
      id: employees.id,
      companyId: employees.companyId,
      code: employees.code,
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

  if (
    lockedEmployees.length !== calculation.totalEmployees ||
    lockedEmployees.length !== rows.length + held.length + skipped.length
  ) {
    throw new Error("Eligible employee roster changed after payroll calculation; retry the next scheduler tick.");
  }

  const calculatedByEmployee = new Map(rows.map((row) => [row.employeeId, row]));
  const heldByEmployee = new Map(held.map((item) => [item.employeeId, item]));
  const skippedByEmployee = new Map(skipped.map((item) => [item.employeeId, item]));
  for (const employee of lockedEmployees) {
    const row = calculatedByEmployee.get(employee.id);
    const heldEmployee = heldByEmployee.get(employee.id);
    const skippedEmployee = skippedByEmployee.get(employee.id);
    const snapshot = row ?? heldEmployee ?? skippedEmployee;
    if (!snapshot || employee.code !== snapshot.employeeCode || employee.joinDate !== snapshot.joinDate) {
      throw new Error("Employee eligibility changed after payroll calculation; no payroll was posted.");
    }
    assertSalaryUnchanged(employee, row, skippedEmployee);
  }
}

function assertSalaryUnchanged(
  employee: Pick<typeof employees.$inferSelect, "monthlySalary" | "monthlySalaryZmw">,
  row: MonthlyPayrollCalculation["rows"][number] | undefined,
  skippedEmployee: MonthlyPayrollCalculation["skipped"][number] | undefined
) {
  if (row?.salaryCurrency === "ZMW") {
    if (employee.monthlySalaryZmw == null || !toMoney(employee.monthlySalaryZmw).eq(row.nativeSalaryZmw ?? "0")) {
      throw new Error(`Native salary changed for ${row.employeeName}; no payroll was posted.`);
    }
  } else if (row) {
    if (employee.monthlySalaryZmw != null || !toMoney(employee.monthlySalary).eq(row.baseSalary)) {
      throw new Error(`Monthly salary changed for ${row.employeeName}; no payroll was posted.`);
    }
  } else if (skippedEmployee) {
    const native = employee.monthlySalaryZmw == null ? null : parseMoneyInput(employee.monthlySalaryZmw);
    const monthlyRaw = employee.monthlySalary;
    const monthly = monthlyRaw == null || monthlyRaw.trim() === "" ? null : parseMoneyInput(monthlyRaw);
    const monthlyIsBlank = monthlyRaw == null || monthlyRaw.trim() === "";
    const stillUnpaid =
      employee.monthlySalaryZmw != null
        ? native != null && native.eq(0)
        : monthlyIsBlank || (monthly != null && monthly.eq(0));
    if (!stillUnpaid) {
      throw new Error(
        `Salary was added or changed for skipped employee ${skippedEmployee.employeeName}; no payroll was posted.`
      );
    }
  }
}

async function assertGroupsUnchanged(tx: DbTransaction, calculation: MonthlyPayrollCalculation) {
  const { companyId, rows } = calculation;
  const employeeIds = rows.map((row) => row.employeeId);
  const currentGroupRows = await tx
    .select({
      employeeId: employeeGroupMembers.employeeId,
      groupId: employeeGroups.id,
      groupName: employeeGroups.name,
    })
    .from(employeeGroupMembers)
    .innerJoin(employeeGroups, eq(employeeGroupMembers.employeeGroupId, employeeGroups.id))
    .where(
      and(
        eq(employeeGroups.companyId, companyId),
        eq(employeeGroups.groupType, "Employee"),
        eq(employeeGroups.active, true),
        inArray(employeeGroupMembers.employeeId, employeeIds)
      )
    );
  const groupsByEmployee = new Map<number, Map<number, string>>();
  for (const group of currentGroupRows) {
    if (!group.groupName.trim()) continue;
    const memberships = groupsByEmployee.get(group.employeeId) ?? new Map<number, string>();
    memberships.set(group.groupId, group.groupName.trim());
    groupsByEmployee.set(group.employeeId, memberships);
  }
  for (const row of rows) {
    const names = [...(groupsByEmployee.get(row.employeeId)?.values() ?? [])].sort();
    const currentGroupName = names.length === 0 ? null : names.length === 1 ? names[0] : "__multiple__";
    if (currentGroupName !== row.groupName) {
      throw new Error(`Employee group changed for ${row.employeeName}; no payroll was posted.`);
    }
  }
}

async function assertRatesUnchanged(tx: DbTransaction, calculation: MonthlyPayrollCalculation) {
  const { companyId, payrollDate, rows } = calculation;
  const nativeRows = rows.filter((row) => row.salaryCurrency === "ZMW");
  if (nativeRows.length > 0) {
    // The company's USD->ZMW rate (stored as ZMW per USD) dated on or before the payroll date.
    const approvedRate = await latestQuote(tx, {
      companyId,
      store: "company",
      quotedCurrency: "ZMW",
      direction: "UNITS_PER_USD",
      onOrBefore: payrollDate,
    });
    if (!approvedRate || nativeRows.some((row) => !toMoney(row.salaryExchangeRate).eq(approvedRate.storedRate))) {
      throw new Error("The approved USD/ZMW rate changed after payroll calculation; no payroll was posted.");
    }
  }
}
