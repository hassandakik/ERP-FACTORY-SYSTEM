import { and, asc, eq, isNull, sql } from "drizzle-orm";
import {
  employees,
  factoryAttendanceDevicePeople as people,
  factoryAttendanceScanEvents as scans,
  factoryWorkers,
} from "@shared/schema";
import type { Database } from "../../db";

/** One page of the device's PIN mappings, and the PINs it has reported that nobody is linked to. */
export async function loadDeviceMappings(db: Database, companyId: number, deviceId: number, offset: number) {
  const [mappingRows, unknownPins] = await Promise.all([
    db
      .select({
        id: people.id,
        deviceUserId: people.deviceUserId,
        workerId: people.workerId,
        employeeId: people.employeeId,
        active: people.active,
        workerName: factoryWorkers.fullName,
        employeeFirstName: employees.firstName,
        employeeLastName: employees.lastName,
      })
      .from(people)
      .leftJoin(
        factoryWorkers,
        and(eq(people.workerId, factoryWorkers.id), eq(people.companyId, factoryWorkers.companyId))
      )
      .leftJoin(employees, and(eq(people.employeeId, employees.id), eq(people.companyId, employees.companyId)))
      .where(and(eq(people.companyId, companyId), eq(people.deviceId, deviceId)))
      .orderBy(asc(people.id))
      .limit(501)
      .offset(offset),
    db
      .select({ deviceUserId: scans.deviceUserId, count: sql<number>`count(*)::int` })
      .from(scans)
      .leftJoin(
        people,
        and(
          eq(people.companyId, scans.companyId),
          eq(people.deviceId, scans.deviceId),
          eq(people.deviceUserId, scans.deviceUserId)
        )
      )
      .where(and(eq(scans.companyId, companyId), eq(scans.deviceId, deviceId), isNull(people.id)))
      .groupBy(scans.deviceUserId)
      .orderBy(asc(scans.deviceUserId))
      .limit(100),
  ]);
  return { mappings: mappingRows.slice(0, 500), mappingsMore: mappingRows.length > 500, unknownPins };
}
