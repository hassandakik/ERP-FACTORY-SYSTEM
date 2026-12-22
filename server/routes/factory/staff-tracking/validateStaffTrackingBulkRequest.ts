// Extracted from ./registerStaffTrackingBulkRoute.ts
import type { Request, Response } from "express";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../../../db";
import { factoryStaffTrackingMessages } from "../../../i18n/factoryStaffTrackingMessages";
import { requireAttendanceEditApproval } from "../attendanceEditPolicy";
import { employees, factoryAttendance, factoryWorkers } from "@shared/schema";
import { loadActiveProductionWorkerLinks } from "../../../services/factory/production-worker-links/productionWorkerLinks";
import {
  isNew,
  type NormalizedTrackingRow,
  numberOrNull,
  type PeriodType,
  type PersonType,
  type TrackingPage,
  type TrackingStatus,
} from "./factoryStaffTrackingValueHelpers";
import {
  canAccessTrackingPage,
  getFactoryCompanyId,
  ISO_DATE,
  loadClosure,
  loadWorkerGroupNames,
  PAGE_TYPES,
  PERIOD_TYPES,
  STATUSES,
} from "./factoryStaffTrackingQueries";

export async function validateStaffTrackingBulkRequest(req: Request, res: Response) {
  const companyId = getFactoryCompanyId(req);
  if (!companyId)
    return {
      done: true as const,
      value: res.status(400).json({ message: factoryStaffTrackingMessages.noFactoryCompany }),
    };

  const page = String(req.body?.page || "") as TrackingPage;
  const periodType = String(req.body?.periodType || "") as PeriodType;
  const periodStart = String(req.body?.periodStart || "");
  const periodEnd = String(req.body?.periodEnd || "");
  const finalize = req.body?.finalize === true;
  const records = Array.isArray(req.body?.records) ? req.body.records : [];

  if (
    !PAGE_TYPES.has(page) ||
    !PERIOD_TYPES.has(periodType) ||
    !ISO_DATE.test(periodStart) ||
    !ISO_DATE.test(periodEnd) ||
    periodEnd < periodStart
  ) {
    return {
      done: true as const,
      value: res.status(400).json({ message: factoryStaffTrackingMessages.invalidPeriod }),
    };
  }
  if (!(await canAccessTrackingPage(req, companyId, page))) {
    return {
      done: true as const,
      value: res.status(403).json({
        message: factoryStaffTrackingMessages.forbiddenTab,
      }),
    };
  }
  const notesOnly = req.body?.notesOnly === true;
  if (
    notesOnly &&
    (page !== "production" || periodType !== "daily" || periodStart !== periodEnd || finalize ||
      records.length === 0 || records.length > 500 || records.some((record: { notes?: unknown }) =>
        typeof record.notes !== "string" || record.notes.length > 4000 || record.notes !== records[0].notes))
  ) {
    return { done: true as const, value: res.status(400).json({ message: "Invalid daily production note" }) };
  }
  if (finalize && (page !== "production" || periodType !== "daily" || periodStart !== periodEnd)) {
    return {
      done: true as const,
      value: res.status(400).json({ message: "End Production is only available for a single daily production date" }),
    };
  }
  if (records.length === 0 || records.length > 500) {
    return {
      done: true as const,
      value: res.status(400).json({ message: factoryStaffTrackingMessages.invalidRecordCount }),
    };
  }

  const attendanceApprover =
    page === "attendance"
      ? await requireAttendanceEditApproval(req, res, companyId, [periodStart, periodEnd], {
          adminUsername: req.body?.adminUsername,
          adminPassword: req.body?.adminPassword,
        })
      : null;
  if (attendanceApprover === undefined) return { done: true as const, value: undefined };

  if (page === "production") {
    const existingClosure = await loadClosure(companyId, page, periodType, periodStart, periodEnd);
    if (existingClosure) {
      return {
        done: true as const,
        value: res.status(409).json({
          message: "Production has already ended for this day and is locked",
          finalized: true,
          finalizedAt: existingClosure.endedAt,
        }),
      };
    }
  }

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

  const normalizedRecords: NormalizedTrackingRow[] = [];
  const recordKeys = new Set<string>();

  for (const raw of records) {
    const personType = String(raw?.personType || "") as PersonType;
    const personId = Number(raw?.personId);
    const requestedStatus = String(raw?.status || "Present") as TrackingStatus;
    if (!Number.isInteger(personId) || personId <= 0 || (page === "attendance" && !STATUSES.has(requestedStatus))) {
      return { done: true as const, value: res.status(400).json({ message: factoryStaffTrackingMessages.invalidRow }) };
    }
    if (
      (personType === "worker" && !workerIds.has(personId)) ||
      (personType === "employee" && !employeeIds.has(personId))
    ) {
      return {
        done: true as const,
        value: res.status(400).json({ message: factoryStaffTrackingMessages.personOutsideFactory }),
      };
    }
    if (personType !== "worker" && personType !== "employee") {
      return {
        done: true as const,
        value: res.status(400).json({ message: factoryStaffTrackingMessages.invalidPersonType }),
      };
    }
    if (page === "production" && personType !== "worker") {
      return {
        done: true as const,
        value: res.status(400).json({ message: "Production Targets only supports factory workers" }),
      };
    }
    if (page === "production" && personType === "worker" && !workerGroupNames.has(personId)) {
      return {
        done: true as const,
        value: res.status(400).json({ message: "Worker is not assigned to a saved Production Planner group" }),
      };
    }

    const recordKey = `${personType}:${personId}`;
    if (recordKeys.has(recordKey)) {
      return {
        done: true as const,
        value: res.status(400).json({ message: factoryStaffTrackingMessages.duplicatePersonInBatch }),
      };
    }
    recordKeys.add(recordKey);

    const category =
      String(raw?.category || "")
        .trim()
        .slice(0, 150) || null;
    const notes = notesOnly ? String(raw.notes) : String(raw?.notes || "").trim().slice(0, 4000) || null;
    const categoryOverridden = page === "production" && periodType === "daily" && raw?.categoryOverridden === true;
    const targetBales = numberOrNull(raw?.targetBales);
    const targetBalesOverridden =
      page === "production" && periodType === "daily" && raw?.targetBalesOverridden === true;
    const requestedProducedBales = numberOrNull(raw?.producedBales);
    const producedBales = page === "production" ? null : requestedProducedBales;
    if (
      (raw?.targetBales !== null &&
        raw?.targetBales !== undefined &&
        raw?.targetBales !== "" &&
        targetBales === null) ||
      (page !== "production" &&
        raw?.producedBales !== null &&
        raw?.producedBales !== undefined &&
        raw?.producedBales !== "" &&
        requestedProducedBales === null)
    ) {
      return {
        done: true as const,
        value: res.status(400).json({ message: factoryStaffTrackingMessages.invalidBaleNumbers }),
      };
    }

    const status: TrackingStatus =
      page === "production"
        ? isNew(workerJoinDates.get(personId), periodStart, periodEnd)
          ? "New"
          : productionAttendance.get(personId) === "Absent"
            ? "Absent"
            : "Present"
        : requestedStatus;

    normalizedRecords.push({
      personType,
      personId,
      groupName:
        personType === "worker"
          ? page === "attendance"
            ? "All Workers"
            : (workerGroupNames.get(personId)?.[0] ?? null)
          : null,
      category: notesOnly ? null : category,
      categoryOverridden: !notesOnly && categoryOverridden,
      notes,
      targetBales: notesOnly ? null : targetBales,
      targetBalesOverridden: !notesOnly && targetBalesOverridden,
      producedBales,
      status,
    });
  }
  return {
    done: false as const,
    companyId,
    page,
    periodType,
    periodStart,
    periodEnd,
    finalize,
    notesOnly,
    records,
    attendanceApprover,
    activeProductionLinks,
    normalizedRecords,
  };
}
