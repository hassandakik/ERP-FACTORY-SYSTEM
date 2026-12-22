import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../../db";
import { employees, factoryAttendance, factoryWorkers } from "@shared/schema";
export async function trackingRoster(companyId: number) {
  const allWorkers = await db
    .select({ id: factoryWorkers.id, dateJoined: factoryWorkers.dateJoined })
    .from(factoryWorkers)
    .where(eq(factoryWorkers.companyId, companyId));
  const allEmployees = await db
    .select({ id: employees.id })
    .from(employees)
    .where(
      and(
        eq(employees.companyId, companyId),
        eq(employees.employeeType, "Employee"),
        sql`${employees.deletedAt} IS NULL`
      )
    );
  const workerIds = new Set(allWorkers.map((row) => row.id));
  const workerJoinDates = new Map(allWorkers.map((row) => [row.id, row.dateJoined]));
  const employeeIds = new Set(allEmployees.map((row) => row.id));
  return { workerIds, workerJoinDates, employeeIds };
}
export function dailyAttendance(companyId: number, periodStart: string, workerIds: Set<number>) {
  return db
    .select({ workerId: factoryAttendance.workerId, status: factoryAttendance.status })
    .from(factoryAttendance)
    .where(
      and(
        eq(factoryAttendance.companyId, companyId),
        eq(factoryAttendance.attendanceDate, periodStart),
        inArray(factoryAttendance.workerId, [...workerIds])
      )
    );
}
