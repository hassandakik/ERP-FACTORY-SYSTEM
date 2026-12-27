import { db } from "../../../db";
import { firstFound, PermanentDeleteRefused, EMPLOYEE_HAS_HISTORY_MESSAGE } from "./permanent-delete-helpers";
import { sql, and, eq } from "drizzle-orm";
import {
  voucherEntries,
  salaryAdvances,
  erpPayrollRunItems,
  employees,
  employeeGroupMembers,
  employeeBaleRates,
  employeeBalePctRates,
  erpWorkerDocs,
} from "@shared/schema";
import { writeAuditEvent } from "../../audit";

interface PurgeEmployeeInput {
  itemId: number;
  companyId: number;
  sessionUserId: string | undefined;
  sessionUsername: string | undefined;
}

export function purgeEmployee({ itemId, companyId, sessionUserId, sessionUsername }: PurgeEmployeeInput) {
  return db.transaction(async (tx) => {
    if (
      await firstFound(tx, [
        sql`SELECT 1 FROM ${voucherEntries} WHERE ${voucherEntries.employeeId} = ${itemId}`,
        sql`SELECT 1 FROM ${salaryAdvances} WHERE ${salaryAdvances.employeeId} = ${itemId}`,
        sql`SELECT 1 FROM ${erpPayrollRunItems} WHERE ${erpPayrollRunItems.employeeId} = ${itemId}`,
      ])
    ) {
      throw new PermanentDeleteRefused(EMPLOYEE_HAS_HISTORY_MESSAGE);
    }
    const [employee] = await tx
      .select()
      .from(employees)
      .where(and(eq(employees.id, itemId), eq(employees.companyId, companyId)));
    await tx.delete(employeeGroupMembers).where(eq(employeeGroupMembers.employeeId, itemId));
    await tx.delete(employeeBaleRates).where(eq(employeeBaleRates.employeeId, itemId));
    await tx.delete(employeeBalePctRates).where(eq(employeeBalePctRates.employeeId, itemId));
    await tx.delete(erpWorkerDocs).where(eq(erpWorkerDocs.employeeId, itemId));
    await tx.delete(employees).where(and(eq(employees.id, itemId), eq(employees.companyId, companyId)));
    await writeAuditEvent(
      {
        userId: sessionUserId ?? "unknown",
        username: sessionUsername || "unknown",
        companyId: companyId,
        action: "delete",
        tableName: "employees",
        recordId: itemId,
        recordIdentifier: employee?.code ?? null,
        changes: { permanentDelete: { new: true }, employee: { old: employee ?? null } },
      },
      tx
    );
  });
}
