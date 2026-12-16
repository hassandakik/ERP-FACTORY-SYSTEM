// Extracted from ./employees.ts
import { eq, and, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import * as schema from "@shared/schema";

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
