import { eq, ne, and, or, asc, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import * as schema from "@shared/schema";
export {
  createEmployee,
  deleteEmployee,
  getAllEmployees,
  getEmployeeByCode,
  getEmployeesWithBalances,
  updateEmployee,
} from "./getAllEmployees";
export type { CreateEmployeeInput } from "./getAllEmployees";

// Employee Groups

/** A group row with the "Employee" default applied for legacy rows that predate the column. */
export type EmployeeGroupWithType = schema.EmployeeGroup & { groupType: string };

export async function getAllEmployeeGroups(companyId: number): Promise<EmployeeGroupWithType[]> {
  const results = await db
    .select()
    .from(schema.employeeGroups)
    .where(eq(schema.employeeGroups.companyId, companyId))
    .orderBy(asc(schema.employeeGroups.name));
  return results.map((g) => ({
    ...g,
    groupType: g.groupType || "Employee",
  }));
}

/** One employee of the given company, or undefined when the id belongs elsewhere. */
export async function getEmployeeInCompany(id: number, companyId: number): Promise<schema.Employee | undefined> {
  const [employee] = await db
    .select()
    .from(schema.employees)
    .where(and(eq(schema.employees.id, id), eq(schema.employees.companyId, companyId)));
  return employee;
}

type GroupType = "Employee" | "Worker";

function groupScope(id: number, companyId: number, groupType?: GroupType) {
  return and(
    eq(schema.employeeGroups.id, id),
    eq(schema.employeeGroups.companyId, companyId),
    groupType ? eq(schema.employeeGroups.groupType, groupType) : undefined
  );
}

export async function getEmployeeGroupById(
  id: number,
  companyId: number,
  groupType?: GroupType
): Promise<schema.EmployeeGroup | undefined> {
  const [group] = await db
    .select()
    .from(schema.employeeGroups)
    .where(groupScope(id, companyId, groupType));
  return group;
}

export async function createEmployeeGroup(group: schema.InsertEmployeeGroup): Promise<schema.EmployeeGroup> {
  const [created] = await db.insert(schema.employeeGroups).values(group).returning();
  return created;
}

export async function updateEmployeeGroup(
  id: number,
  companyId: number,
  {
    name,
    description,
    active,
    groupType,
  }: {
    name?: string;
    description?: string | null;
    active?: boolean;
    groupType?: GroupType;
  }
): Promise<schema.EmployeeGroup | undefined> {
  if ([name, description, active, groupType].every((value) => value === undefined)) {
    return getEmployeeGroupById(id, companyId);
  }
  const [updated] = await db
    .update(schema.employeeGroups)
    .set({ name, description, active, groupType })
    .where(groupScope(id, companyId))
    .returning();
  return updated;
}

export async function deleteEmployeeGroup(id: number, companyId: number, groupType?: GroupType): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [group] = await tx
      .select({ id: schema.employeeGroups.id })
      .from(schema.employeeGroups)
      .where(groupScope(id, companyId, groupType))
      .for("update");
    if (!group) return false;
    await tx.delete(schema.employeeGroupMembers).where(eq(schema.employeeGroupMembers.employeeGroupId, group.id));
    await tx.delete(schema.employeeGroups).where(groupScope(group.id, companyId, groupType));
    return true;
  });
}

/** A member of a group and an employee record from the same company. */
export interface EmployeeGroupMember {
  id: number;
  employeeId: number | null;
  employeeCode: string | null;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  department: string | null;
}

export async function getEmployeeGroupMembers(
  groupId: number,
  companyId: number,
  groupType?: GroupType
): Promise<EmployeeGroupMember[]> {
  return db
    .select({
      id: schema.employeeGroupMembers.id,
      employeeId: schema.employees.id,
      employeeCode: schema.employees.code,
      firstName: schema.employees.firstName,
      lastName: schema.employees.lastName,
      email: schema.employees.email,
      department: schema.employees.department,
    })
    .from(schema.employeeGroupMembers)
    .innerJoin(schema.employeeGroups, eq(schema.employeeGroupMembers.employeeGroupId, schema.employeeGroups.id))
    .innerJoin(
      schema.employees,
      and(eq(schema.employeeGroupMembers.employeeId, schema.employees.id), eq(schema.employees.companyId, companyId))
    )
    .where(
      and(
        groupScope(groupId, companyId, groupType),
        or(ne(schema.employeeGroups.groupType, "Worker"), eq(schema.employees.employeeType, "Worker"))
      )
    );
}

type AddGroupMemberResult = "ok" | "group-not-found" | "member-not-found" | "worker-required";

export async function addEmployeeToGroup(
  groupId: number,
  employeeId: number,
  companyId: number,
  groupType?: GroupType
): Promise<AddGroupMemberResult> {
  return db.transaction(async (tx) => {
    // Group locking also serializes retries and races with group deletion.
    const [group] = await tx
      .select({ id: schema.employeeGroups.id, type: schema.employeeGroups.groupType })
      .from(schema.employeeGroups)
      .where(groupScope(groupId, companyId, groupType))
      .for("update");
    if (!group) return "group-not-found";
    const [employee] = await tx
      .select({ id: schema.employees.id, type: schema.employees.employeeType })
      .from(schema.employees)
      .where(and(eq(schema.employees.id, employeeId), eq(schema.employees.companyId, companyId)))
      .for("share");
    if (!employee) return "member-not-found";
    if (group.type === "Worker" && employee.type !== "Worker") return "worker-required";

    const [existing] = await tx
      .select({ id: schema.employeeGroupMembers.id })
      .from(schema.employeeGroupMembers)
      .where(
        and(
          eq(schema.employeeGroupMembers.employeeGroupId, group.id),
          eq(schema.employeeGroupMembers.employeeId, employee.id)
        )
      );
    if (!existing) {
      await tx.insert(schema.employeeGroupMembers).values({ employeeGroupId: group.id, employeeId: employee.id });
    }
    return "ok";
  });
}

export async function removeEmployeeFromGroup(
  groupId: number,
  employeeId: number,
  companyId: number,
  groupType?: GroupType
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [group] = await tx
      .select({ id: schema.employeeGroups.id })
      .from(schema.employeeGroups)
      .where(groupScope(groupId, companyId, groupType))
      .for("update");
    if (!group) return false;
    await tx
      .delete(schema.employeeGroupMembers)
      .where(
        and(
          eq(schema.employeeGroupMembers.employeeGroupId, group.id),
          eq(schema.employeeGroupMembers.employeeId, employeeId)
        )
      );
    return true;
  });
}

// Salary Advances

/**
 * A salary advance with its employee's display fields resolved.
 *
 * `amount`/`remainingBalance` are `decimal` columns and therefore arrive as
 * strings. `employeeCode` is normalized to "" and `employeeName` is always
 * populated, so neither is nullable on this shape even though the underlying
 * LEFT JOIN can miss.
 */
export interface SalaryAdvanceWithEmployee {
  id: number;
  companyId: number;
  employeeId: number;
  advanceDate: string;
  amount: string;
  remainingBalance: string;
  voucherId: number | null;
  notes: string | null;
  fullyPaid: boolean;
  isOpeningBalance: boolean;
  createdAt: Date;
  employeeCode: string;
  employeeFirstName: string | null;
  employeeLastName: string | null;
  employeeName: string;
}

export async function getAllSalaryAdvances(companyId: number): Promise<SalaryAdvanceWithEmployee[]> {
  const rows = await db
    .select({
      id: schema.salaryAdvances.id,
      companyId: schema.salaryAdvances.companyId,
      employeeId: schema.salaryAdvances.employeeId,
      advanceDate: schema.salaryAdvances.advanceDate,
      amount: schema.salaryAdvances.amount,
      remainingBalance: schema.salaryAdvances.remainingBalance,
      voucherId: schema.salaryAdvances.voucherId,
      notes: schema.salaryAdvances.notes,
      fullyPaid: schema.salaryAdvances.fullyPaid,
      isOpeningBalance: schema.salaryAdvances.isOpeningBalance,
      createdAt: schema.salaryAdvances.createdAt,
      employeeCode: schema.employees.code,
      employeeFirstName: schema.employees.firstName,
      employeeLastName: schema.employees.lastName,
    })
    .from(schema.salaryAdvances)
    .leftJoin(schema.employees, eq(schema.salaryAdvances.employeeId, schema.employees.id))
    .where(eq(schema.salaryAdvances.companyId, companyId))
    .orderBy(sql`${schema.salaryAdvances.advanceDate} DESC`);

  return rows.map((r) => ({
    ...r,
    employeeName: `${r.employeeFirstName ?? ""} ${r.employeeLastName ?? ""}`.trim() || `Employee #${r.employeeId}`,
    employeeCode: r.employeeCode ?? "",
  }));
}

export async function getSalaryAdvanceById(id: number): Promise<schema.SalaryAdvance | undefined> {
  const [advance] = await db.select().from(schema.salaryAdvances).where(eq(schema.salaryAdvances.id, id));
  return advance;
}

export async function getSalaryAdvancesByEmployee(
  employeeId: number,
  companyId: number
): Promise<schema.SalaryAdvance[]> {
  return await db
    .select()
    .from(schema.salaryAdvances)
    .where(and(eq(schema.salaryAdvances.employeeId, employeeId), eq(schema.salaryAdvances.companyId, companyId)))
    .orderBy(sql`${schema.salaryAdvances.advanceDate} DESC`);
}

export async function deleteSalaryAdvance(id: number): Promise<void> {
  await db.transaction(async (tx) => {
    const [advance] = await tx
      .select({
        id: schema.salaryAdvances.id,
        companyId: schema.salaryAdvances.companyId,
        voucherId: schema.salaryAdvances.voucherId,
      })
      .from(schema.salaryAdvances)
      .where(eq(schema.salaryAdvances.id, id))
      .limit(1);

    if (!advance) return;

    await tx.delete(schema.salaryAdvanceDeductions).where(eq(schema.salaryAdvanceDeductions.salaryAdvanceId, id));
    await tx.delete(schema.salaryAdvances).where(eq(schema.salaryAdvances.id, id));

    // A non-opening salary advance creates an SA-* payment voucher. Deleting the
    // advance must retire that voucher too; otherwise the cash/employee debit stays
    // in accounting forever as an orphan and Net Position drifts from Payroll.
    if (advance.voucherId) {
      await tx
        .update(schema.vouchers)
        .set({ deletedAt: new Date() })
        .where(
          and(
            eq(schema.vouchers.id, advance.voucherId),
            eq(schema.vouchers.companyId, advance.companyId),
            isNull(schema.vouchers.deletedAt)
          )
        );
    }
  });
}

// Salary Advance Deductions

// Employee Bale Rates

export async function getEmployeeBaleRates(employeeId: number, companyId: number): Promise<schema.EmployeeBaleRate[]> {
  return await db
    .select()
    .from(schema.employeeBaleRates)
    .where(and(eq(schema.employeeBaleRates.employeeId, employeeId), eq(schema.employeeBaleRates.companyId, companyId)));
}

export async function setEmployeeBaleRates(
  employeeId: number,
  companyId: number,
  rates: { locationId: number; rate: string; sourceCompanyId?: number | null }[]
): Promise<void> {
  await db
    .delete(schema.employeeBaleRates)
    .where(and(eq(schema.employeeBaleRates.employeeId, employeeId), eq(schema.employeeBaleRates.companyId, companyId)));
  if (rates.length > 0) {
    await db.insert(schema.employeeBaleRates).values(
      rates.map((r) => ({
        companyId,
        employeeId,
        locationId: r.locationId,
        rate: r.rate,
        sourceCompanyId: r.sourceCompanyId ?? null,
      }))
    );
  }
}

export async function getEmployeeBalePctRates(
  employeeId: number,
  companyId: number
): Promise<schema.EmployeeBalePctRate[]> {
  return await db
    .select()
    .from(schema.employeeBalePctRates)
    .where(
      and(eq(schema.employeeBalePctRates.employeeId, employeeId), eq(schema.employeeBalePctRates.companyId, companyId))
    );
}

export async function setEmployeeBalePctRates(
  employeeId: number,
  companyId: number,
  rates: { locationId: number; pct: string; sourceCompanyId?: number | null }[]
): Promise<void> {
  await db
    .delete(schema.employeeBalePctRates)
    .where(
      and(eq(schema.employeeBalePctRates.employeeId, employeeId), eq(schema.employeeBalePctRates.companyId, companyId))
    );
  if (rates.length > 0) {
    await db.insert(schema.employeeBalePctRates).values(
      rates.map((r) => ({
        companyId,
        employeeId,
        locationId: r.locationId,
        pct: r.pct,
        sourceCompanyId: r.sourceCompanyId ?? null,
      }))
    );
  }
}
