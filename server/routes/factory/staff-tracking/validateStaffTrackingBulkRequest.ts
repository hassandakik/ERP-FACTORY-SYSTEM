import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { factoryLocalDate } from "@shared/factoryLocalDate";
import {
  resolveTrackingAssignment,
  loadStaff,
  readPerson,
  readTrackingText,
  validatePerson,
  readQuantities,
} from "./staffTrackingRowValidation";
// Extracted from ./registerStaffTrackingBulkRoute.ts
import type { Request, Response } from "express";

import { factoryStaffTrackingMessages } from "../../../i18n/factoryStaffTrackingMessages";
import { requireAttendanceEditApproval } from "../attendanceEditPolicy";

import { type NormalizedTrackingRow, type PeriodType, type TrackingPage } from "./factoryStaffTrackingValueHelpers";
import { canAccessTrackingPage, getFactoryCompanyId } from "./factoryStaffTrackingQueries";
import {
  ISO_DATE,
  loadClosure,
  PAGE_TYPES,
  PERIOD_TYPES,
} from "../../../services/factory/staff-tracking/factoryStaffTrackingQueries";

export async function validateStaffTrackingBulkRequest(req: Request, res: Response) {
  const companyId = getFactoryCompanyId(req);
  if (!companyId)
    return {
      done: true as const,
      value: res.status(400).json({ message: factoryStaffTrackingMessages.noFactoryCompany }),
    };

  const period = readPeriod(req);
  const { page, periodType, periodStart, periodEnd, finalize, records } = period;
  if (!validPeriod(page, periodType, periodStart, periodEnd)) {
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
  const refusal = validateTrackingAction(req, res, notesOnly, period);
  if (refusal) return refusal;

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

  const staff = await loadStaff(companyId, page, periodType, periodStart);
  const checkStaffAccess = () => {
    const { activeProductionLinks } = staff;
    const normalizedRecords: NormalizedTrackingRow[] = [];
    const recordKeys = new Set<string>();

    for (const raw of records) {
      const person = readPerson(raw);
      const error = validatePerson(person, staff, page);
      if (error) return { done: true as const, value: res.status(400).json({ message: error }) };
      const { personId, personType } = person;
      const recordKey = `${personType}:${personId}`;
      if (recordKeys.has(recordKey)) {
        return {
          done: true as const,
          value: res.status(400).json({ message: factoryStaffTrackingMessages.duplicatePersonInBatch }),
        };
      }
      recordKeys.add(recordKey);

      const { category, notes } = readTrackingText(raw, notesOnly);
      const dailyProduction = page === "production" && periodType === "daily";
      const categoryOverridden = dailyProduction && raw?.categoryOverridden === true;
      const targetBalesOverridden = dailyProduction && raw?.targetBalesOverridden === true;
      const quantities = readQuantities(raw, page);
      if (!quantities) {
        return {
          done: true as const,
          value: res.status(400).json({ message: factoryStaffTrackingMessages.invalidBaleNumbers }),
        };
      }

      const { targetBales, producedBales } = quantities;
      const { status, groupName } = resolveTrackingAssignment(person, staff, page, periodStart, periodEnd);
      normalizedRecords.push({
        personType,
        personId,
        groupName,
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
  };
  return checkStaffAccess();
}

function readPeriod(req: Request) {
  const page = String(req.body?.page || "") as TrackingPage;
  const periodType = String(req.body?.periodType || "") as PeriodType;
  const periodStart = String(req.body?.periodStart || "");
  const periodEnd = String(req.body?.periodEnd || "");
  const finalize = req.body?.finalize === true;
  const records = Array.isArray(req.body?.records) ? req.body.records : [];

  return { page, periodType, periodStart, periodEnd, finalize, records };
}
function validPeriod(page: TrackingPage, periodType: PeriodType, start: string, end: string) {
  return (
    PAGE_TYPES.has(page) && PERIOD_TYPES.has(periodType) && ISO_DATE.test(start) && ISO_DATE.test(end) && end >= start
  );
}
/** A notes-only save carries one identical, bounded note on every record. */
function sharesOneNote(records: Array<{ notes?: unknown }>) {
  return (
    records.length > 0 &&
    records.length <= 500 &&
    records.every(
      (record) => typeof record.notes === "string" && record.notes.length <= 4000 && record.notes === records[0].notes
    )
  );
}
function isSingleProductionDay(page: TrackingPage, periodType: PeriodType, start: string, end: string) {
  return page === "production" && periodType === "daily" && start === end;
}

function validateTrackingAction(
  req: Request,
  res: Response,
  notesOnly: boolean,
  period: ReturnType<typeof readPeriod>
) {
  const { page, periodType, periodStart, periodEnd, finalize, records } = period;
  if (
    notesOnly &&
    (finalize || !isSingleProductionDay(page, periodType, periodStart, periodEnd) || !sharesOneNote(records))
  ) {
    return { done: true as const, value: res.status(400).json({ message: "Invalid daily production note" }) };
  }
  if (finalize && !isSingleProductionDay(page, periodType, periodStart, periodEnd)) {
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

  const role = req.session.currentRole || req.user?.role;
  if (page === "production" && hasRolePermission(role, "company.manager") && carriesNote(notesOnly, records)) {
    if (!isSingleProductionDay(page, periodType, periodStart, periodEnd) || periodStart !== factoryLocalDate()) {
      return {
        done: true as const,
        value: res.status(403).json({ message: factoryStaffTrackingMessages.forbiddenTab }),
      };
    }
  }
  return null;
}

// A regular bulk insert can also carry a note on a new worker record.
function carriesNote(notesOnly: boolean, records: Array<{ notes?: unknown }>) {
  return notesOnly || records.some((row) => row.notes != null);
}
