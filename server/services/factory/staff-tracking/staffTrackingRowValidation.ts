// Extracted from ./registerStaffTrackingBulkRoute.ts

import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../../../db";
import { factoryStaffTrackingMessages } from "../../../i18n/factoryStaffTrackingMessages";

import { employees, factoryAttendance, factoryWorkers } from "@shared/schema";
import { loadActiveProductionWorkerLinks } from "../production-worker-links/productionWorkerLinks";
import {
  isNew,
  numberOrNull,
  type PeriodType,
  type PersonType,
  type TrackingPage,
  type TrackingStatus,
} from "../../../routes/factory/staff-tracking/factoryStaffTrackingValueHelpers";
import { loadWorkerGroupNames, STATUSES } from "../../../routes/factory/staff-tracking/factoryStaffTrackingQueries";
export async function loadStaff(companyId: number, page: TrackingPage, periodType: PeriodType, periodStart: string) {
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
  const workerGroupNames = await loadWorkerGroupNames(companyId);
  const activeProductionLinks =
    page === "production" && periodType === "daily"
      ? await loadActiveProductionWorkerLinks(companyId, periodStart)
      : [];
  const productionAttendance = new Map<number, string>();

  if (page === "production" && periodType === "daily" && workerIds.size > 0) {
    const attendanceRows = await db
      .select({ workerId: factoryAttendance.workerId, status: factoryAttendance.status })
      .from(factoryAttendance)
      .where(
        and(
          eq(factoryAttendance.companyId, companyId),
          eq(factoryAttendance.attendanceDate, periodStart),
          inArray(factoryAttendance.workerId, [...workerIds])
        )
      );
    attendanceRows.forEach((row) => productionAttendance.set(row.workerId, row.status));
  }

  return { workerIds, employeeIds, workerGroupNames, workerJoinDates, activeProductionLinks, productionAttendance };
}
type Staff = Awaited<ReturnType<typeof loadStaff>>;
type RawTrackingRow = Record<string, unknown>;
export function readPerson(raw: RawTrackingRow) {
  const personType = String(raw?.personType || "") as PersonType;
  const personId = Number(raw?.personId);
  const requestedStatus = String(raw?.status || "Present") as TrackingStatus;

  return { personType, personId, requestedStatus };
}
export function validatePerson(person: ReturnType<typeof readPerson>, staff: Staff, page: TrackingPage) {
  const { personType, personId, requestedStatus } = person;
  if (!Number.isInteger(personId) || personId <= 0 || (page === "attendance" && !STATUSES.has(requestedStatus)))
    return factoryStaffTrackingMessages.invalidRow;
  if (outsideFactory(personType, personId, staff)) return factoryStaffTrackingMessages.personOutsideFactory;
  if (personType !== "employee" && personType !== "worker") return factoryStaffTrackingMessages.invalidPersonType;
  if (page === "production") return productionWorkerError(personType, personId, staff);
  return null;
}
function outsideFactory(personType: PersonType, personId: number, { workerIds, employeeIds }: Staff) {
  return (
    (personType === "worker" && !workerIds.has(personId)) || (personType === "employee" && !employeeIds.has(personId))
  );
}
function productionWorkerError(personType: PersonType, personId: number, staff: Staff) {
  if (personType !== "worker") return "Production Targets only supports factory workers";
  if (!staff.workerGroupNames.has(personId)) return "Worker is not assigned to a saved Production Planner group";
  return null;
}
export function readTrackingText(raw: RawTrackingRow, notesOnly: boolean) {
  const category =
    String(raw?.category || "")
      .trim()
      .slice(0, 150) || null;
  const notes = notesOnly
    ? String(raw?.notes)
    : String(raw?.notes || "")
        .trim()
        .slice(0, 4000) || null;

  return { category, notes };
}
function invalidQuantity(input: unknown, value: number | null) {
  return input !== null && input !== undefined && input !== "" && value === null;
}
export function readQuantities(raw: RawTrackingRow, page: TrackingPage) {
  const targetBales = numberOrNull(raw?.targetBales);
  const requestedProducedBales = numberOrNull(raw?.producedBales);
  if (
    invalidQuantity(raw?.targetBales, targetBales) ||
    (page !== "production" && invalidQuantity(raw?.producedBales, requestedProducedBales))
  )
    return null;
  return { targetBales, producedBales: page === "production" ? null : requestedProducedBales };
}

export function resolveTrackingAssignment(
  person: ReturnType<typeof readPerson>,
  staff: Staff,
  page: TrackingPage,
  periodStart: string,
  periodEnd: string
) {
  const { personId, personType, requestedStatus } = person;
  const { workerJoinDates, productionAttendance, workerGroupNames } = staff;
  const status: TrackingStatus =
    page === "production"
      ? isNew(workerJoinDates.get(personId), periodStart, periodEnd)
        ? "New"
        : productionAttendance.get(personId) === "Absent"
          ? "Absent"
          : "Present"
      : requestedStatus;

  return {
    status,
    groupName:
      personType === "worker"
        ? page === "attendance"
          ? "All Workers"
          : (workerGroupNames.get(personId)?.[0] ?? null)
        : null,
  };
}
