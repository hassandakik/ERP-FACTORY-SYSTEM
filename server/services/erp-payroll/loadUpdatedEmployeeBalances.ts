import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../db";
import { toMoney } from "../../lib/money";
import { employees } from "@shared/schema";

/**
 * Read the final balances for a whole payroll batch in one company-scoped
 * SELECT, preserving response order, duplicates and missing-row zero defaults.
 * Called AFTER the posting transaction has committed, just like the prior
 * per-employee lookup. Does not modify balances or vouchers.
 */
export async function attachUpdatedEmployeeBalances<T extends { employeeId: number }>(
  companyId: number,
  results: readonly T[]
): Promise<Array<T & { newBalance: number }>> {
  const ids = [
    ...new Set(results.map((result) => Number(result.employeeId)).filter((id) => Number.isSafeInteger(id) && id > 0)),
  ];
  if (!ids.length) return results.map((result) => ({ ...result, newBalance: 0 }));
  const rows = await db
    .select({ id: employees.id, currentBalance: employees.currentBalance })
    .from(employees)
    .where(and(eq(employees.companyId, companyId), inArray(employees.id, ids)));
  const balances = new Map(rows.map((row) => [row.id, toMoney(row.currentBalance).toNumber()]));
  return results.map((result) => ({ ...result, newBalance: balances.get(Number(result.employeeId)) ?? 0 }));
}
