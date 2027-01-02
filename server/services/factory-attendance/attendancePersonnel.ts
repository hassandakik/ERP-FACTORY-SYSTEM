import { and, asc, eq, ilike, isNull, or } from "drizzle-orm";
import { employees, factoryWorkers } from "@shared/schema";
import type { Database, DbTransaction } from "../../db";
/** Active workers and office employees matching the search, at most 100 of each kind. */
export async function searchPersonnel(db: Database | DbTransaction, companyId: number, q: string, limit = 100) {
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const [workerRows, employeeRows] = await Promise.all([
    db
      .select({ id: factoryWorkers.id, name: factoryWorkers.fullName, code: factoryWorkers.employeeCode })
      .from(factoryWorkers)
      .where(
        and(
          eq(factoryWorkers.companyId, companyId),
          eq(factoryWorkers.active, true),
          q ? or(ilike(factoryWorkers.fullName, pattern), ilike(factoryWorkers.employeeCode, pattern)) : undefined
        )
      )
      .orderBy(asc(factoryWorkers.fullName))
      .limit(limit + 1),
    db
      .select({ id: employees.id, firstName: employees.firstName, lastName: employees.lastName, code: employees.code })
      .from(employees)
      .where(
        and(
          eq(employees.companyId, companyId),
          eq(employees.active, true),
          eq(employees.employeeType, "Employee"),
          isNull(employees.deletedAt),
          q
            ? or(
                ilike(employees.firstName, pattern),
                ilike(employees.lastName, pattern),
                ilike(employees.code, pattern)
              )
            : undefined
        )
      )
      .orderBy(asc(employees.firstName))
      .limit(limit + 1),
  ]);
  return {
    people: [
      ...workerRows.slice(0, limit).map((row) => ({ ...row, kind: "worker" as const })),
      ...employeeRows.slice(0, limit).map((row) => ({
        id: row.id,
        name: `${row.firstName} ${row.lastName ?? ""}`.trim(),
        code: row.code,
        kind: "employee" as const,
      })),
    ],
    peopleTruncated: workerRows.length > limit || employeeRows.length > limit,
  };
}
