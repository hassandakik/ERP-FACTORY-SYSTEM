/** Bounded, company-scoped reads behind the machine attendance report. */
import { and, asc, eq, gte, lt, lte } from "drizzle-orm";
import {
  employeeAttendance,
  employees,
  factoryAttendance,
  factoryAttendanceDevicePeople,
  factoryAttendanceDevices,
  factoryAttendanceScanEvents,
  factoryAttendanceShiftDays,
  factoryWorkers,
  locations,
} from "@shared/schema";
import type { DatabaseOrTransaction } from "../../db";
import { AttendanceDeviceError } from "./deviceManagement";
import { addCalendarDays } from "./machineDayCalculation";

const days = factoryAttendanceShiftDays;
const mappings = factoryAttendanceDevicePeople;
const devices = factoryAttendanceDevices;
const scans = factoryAttendanceScanEvents;

/** Workers, office employees and locations of the company. */
async function loadRoster(db: DatabaseOrTransaction, companyId: number) {
  const [workerRows, employeeRows, locationRows] = await Promise.all([
    db
      .select({
        id: factoryWorkers.id,
        name: factoryWorkers.fullName,
        code: factoryWorkers.employeeCode,
        active: factoryWorkers.active,
        contractStartDate: factoryWorkers.contractStartDate,
        contractEndDate: factoryWorkers.contractEndDate,
        baseSalary: factoryWorkers.baseSalary,
        hourlyRate: factoryWorkers.hourlyRate,
        overtimeRate: factoryWorkers.overtimeRate,
        salaryType: factoryWorkers.salaryType,
        payFrequency: factoryWorkers.payFrequency,
      })
      .from(factoryWorkers)
      .where(eq(factoryWorkers.companyId, companyId))
      .orderBy(asc(factoryWorkers.fullName))
      .limit(5001),
    db
      .select({
        id: employees.id,
        firstName: employees.firstName,
        lastName: employees.lastName,
        code: employees.code,
        active: employees.active,
        deletedAt: employees.deletedAt,
        joinDate: employees.joinDate,
      })
      .from(employees)
      .where(and(eq(employees.companyId, companyId), eq(employees.employeeType, "Employee")))
      .orderBy(asc(employees.firstName))
      .limit(5001),
    db
      .select({ id: locations.id, name: locations.name, active: locations.active })
      .from(locations)
      .where(eq(locations.companyId, companyId))
      .orderBy(asc(locations.name))
      .limit(1001),
  ]);
  return { workerRows, employeeRows, locationRows };
}

/** Terminals, PIN mappings and the scans between two calendar days (inclusive). */
async function loadDeviceEvidence(db: DatabaseOrTransaction, companyId: number, start: string, end: string) {
  const [deviceRows, mappingRows, eventRows] = await Promise.all([
    db
      .select({
        id: devices.id,
        locationId: devices.locationId,
        timezone: devices.timezone,
        enabled: devices.enabled,
        lastSeenAt: devices.lastSeenAt,
        lastSyncAt: devices.lastSyncAt,
      })
      .from(devices)
      .where(eq(devices.companyId, companyId))
      .limit(501),
    db
      .select({
        workerId: mappings.workerId,
        employeeId: mappings.employeeId,
        deviceId: mappings.deviceId,
        active: mappings.active,
      })
      .from(mappings)
      .where(eq(mappings.companyId, companyId))
      .limit(20001),
    db
      .select({
        id: scans.id,
        processedAt: scans.processedAt,
        workerId: mappings.workerId,
        employeeId: mappings.employeeId,
        deviceId: scans.deviceId,
        mappingActive: mappings.active,
        mappingUpdatedAt: mappings.updatedAt,
        locationId: scans.locationId,
        timezone: scans.deviceTimezone,
        deviceUserId: scans.deviceUserId,
        localAt: scans.deviceLocalAt,
        occurredAt: scans.occurredAt,
        punchState: scans.punchState,
        verifyMode: scans.verifyMode,
      })
      .from(scans)
      .leftJoin(
        mappings,
        and(
          eq(mappings.companyId, scans.companyId),
          eq(mappings.deviceId, scans.deviceId),
          eq(mappings.deviceUserId, scans.deviceUserId)
        )
      )
      .where(
        and(
          eq(scans.companyId, companyId),
          gte(scans.deviceLocalAt, start + " 00:00:00"),
          lt(scans.deviceLocalAt, addCalendarDays(end, 1) + " 00:00:00")
        )
      )
      .orderBy(asc(scans.id))
      .limit(50001),
  ]);
  return { deviceRows, mappingRows, eventRows };
}

/** What the official registers already hold for the period. */
async function loadOfficialAttendance(db: DatabaseOrTransaction, companyId: number, from: string, to: string) {
  const [workerOfficial, employeeOfficial] = await Promise.all([
    db
      .select({
        id: factoryAttendance.id,
        workerId: factoryAttendance.workerId,
        date: factoryAttendance.attendanceDate,
        status: factoryAttendance.status,
      })
      .from(factoryAttendance)
      .where(
        and(
          eq(factoryAttendance.companyId, companyId),
          gte(factoryAttendance.attendanceDate, from),
          lte(factoryAttendance.attendanceDate, to)
        )
      )
      .limit(30001),
    db
      .select({
        id: employeeAttendance.id,
        employeeId: employeeAttendance.employeeId,
        date: employeeAttendance.attendanceDate,
        status: employeeAttendance.status,
      })
      .from(employeeAttendance)
      .where(
        and(
          eq(employeeAttendance.companyId, companyId),
          gte(employeeAttendance.attendanceDate, from),
          lte(employeeAttendance.attendanceDate, to)
        )
      )
      .limit(30001),
  ]);
  return { workerOfficial, employeeOfficial };
}

/** Schedules and scans two days either side of the period, so night shifts keep their neighbours. */
export async function loadMachineReportData(db: DatabaseOrTransaction, companyId: number, from: string, to: string) {
  const start = addCalendarDays(from, -2);
  const end = addCalendarDays(to, 2);
  const [scheduleRows, roster, evidence, official] = await Promise.all([
    db
      .select()
      .from(days)
      .where(and(eq(days.companyId, companyId), gte(days.workDate, start), lte(days.workDate, end)))
      .orderBy(asc(days.workDate), asc(days.id))
      .limit(6501),
    loadRoster(db, companyId),
    loadDeviceEvidence(db, companyId, start, end),
    loadOfficialAttendance(db, companyId, from, to),
  ]);
  const data = { scheduleRows, ...roster, ...evidence, ...official };
  assertWithinLimits(data);
  return data;
}

const ROW_LIMITS = {
  scheduleRows: 6500,
  workerRows: 5000,
  employeeRows: 5000,
  locationRows: 1000,
  deviceRows: 500,
  mappingRows: 20000,
  eventRows: 50000,
  workerOfficial: 30000,
  employeeOfficial: 30000,
} as const;

function assertWithinLimits(data: Record<keyof typeof ROW_LIMITS, readonly unknown[]>) {
  const tooLarge = (Object.keys(ROW_LIMITS) as (keyof typeof ROW_LIMITS)[]).some(
    (name) => data[name].length > ROW_LIMITS[name]
  );
  if (tooLarge) {
    throw new AttendanceDeviceError(
      "Attendance report is too large; use a shorter date range. No partial approval is allowed."
    );
  }
}

export type MachineReportData = Awaited<ReturnType<typeof loadMachineReportData>>;
export type ScheduleDay = MachineReportData["scheduleRows"][number];
export type ScanEvent = MachineReportData["eventRows"][number];
