// Extracted from ./registerStaffTrackingReadRoutes.ts
import type { Request, Response } from "express";
import { eq, sql } from "drizzle-orm";
import { db } from "../../../db";
import { factoryStaffTrackingMessages } from "../../../i18n/factoryStaffTrackingMessages";
import { isProductionTargetsRosterWorker } from "../../../services/factory/productionTargetsRoster";
import {
  loadProductionPeriodSummary,
  type ProductionPeriodWorker,
} from "../../../services/factory/productionPeriodSummary";
import { resultRows } from "../../../lib/queryResult";
import { factoryWorkers } from "@shared/schema";
import {
  indexProductionWorkerLinks,
  loadActiveProductionWorkerLinks,
} from "../../../services/factory/production-worker-links/productionWorkerLinks";
import { joinedByPeriodEnd, type SavedTrackingRow } from "./factoryStaffTrackingValueHelpers";
import { canAccessTrackingPage, getFactoryCompanyId, parseTrackingQuery } from "./factoryStaffTrackingQueries";
import {
  loadClosure,
  loadWorkerGroupNames,
} from "../../../services/factory/staff-tracking/factoryStaffTrackingQueries";

export async function loadStaffTrackingPage(req: Request, res: Response) {
  const companyId = getFactoryCompanyId(req);
  if (!companyId)
    return {
      done: true as const,
      value: res.status(400).json({ message: factoryStaffTrackingMessages.noFactoryCompany }),
    };
  const query = parseTrackingQuery(req);
  if (!query)
    return {
      done: true as const,
      value: res.status(400).json({ message: factoryStaffTrackingMessages.invalidPeriod }),
    };
  if (!(await canAccessTrackingPage(req, companyId, query.page))) {
    return {
      done: true as const,
      value: res.status(403).json({
        message: factoryStaffTrackingMessages.forbiddenTab,
      }),
    };
  }

  const closure =
    query.page === "production"
      ? await loadClosure(companyId, query.page, query.periodType, query.periodStart, query.periodEnd)
      : null;
  const finalized = Boolean(closure);

  const savedResult = await db.execute(sql`
        SELECT
          person_type AS "personType",
          person_id AS "personId",
          group_name AS "groupName",
          category,
          category_overridden AS "categoryOverridden",
          target_bales AS "targetBales",
          target_overridden AS "targetBalesOverridden",
          produced_bales AS "producedBales",
          status,
          notes
        FROM factory_staff_tracking_entries
        WHERE company_id = ${companyId}
          AND page_type = ${query.page}
          AND period_type = ${query.periodType}
          AND period_start = ${query.periodStart}
          AND period_end = ${query.periodEnd}
      `);
  const saved = resultRows(savedResult) as SavedTrackingRow[];
  const savedMap = new Map(saved.map((row) => [`${row.personType}:${row.personId}`, row]));

  const workers = await db
    .select({
      id: factoryWorkers.id,
      fullName: factoryWorkers.fullName,
      employeeCode: factoryWorkers.employeeCode,
      department: factoryWorkers.department,
      position: factoryWorkers.position,
      dateJoined: factoryWorkers.dateJoined,
      active: factoryWorkers.active,
    })
    .from(factoryWorkers)
    .where(eq(factoryWorkers.companyId, companyId))
    .orderBy(factoryWorkers.fullName);

  const workerGroupNames = await loadWorkerGroupNames(companyId);
  const activeProductionLinks =
    query.page === "production" && query.periodType === "daily"
      ? await loadActiveProductionWorkerLinks(companyId, query.periodStart)
      : [];
  const productionLinkByWorker = indexProductionWorkerLinks(activeProductionLinks);
  const includedWorkers = workers.filter((person) => {
    const savedForPeriod = savedMap.has(`worker:${person.id}`);
    if (query.page === "production") {
      // Keep today's Production Targets table and bonus checkout on the
      // exact same per-day membership contract.
      return isProductionTargetsRosterWorker({
        finalized,
        savedForPeriod,
        plannerAssigned: workerGroupNames.has(person.id),
        linkedForPeriod: productionLinkByWorker.has(person.id),
        active: person.active,
        joinedByPeriodEnd: joinedByPeriodEnd(person.dateJoined, query.periodEnd),
      });
    }

    // Attendance must include every factory worker, regardless of Production Planner group membership.
    // The separate ERP employees table is intentionally not included here.
    return savedForPeriod || (person.active && joinedByPeriodEnd(person.dateJoined, query.periodEnd));
  });

  // Weekly/monthly Production Targets are read-only rollups of DAILY
  // targets, attendance and physical bale credits. A saved weekly row
  // does not contain the worker's date-effective daily target.
  if (query.page === "production" && query.periodType !== "daily") {
    // Use the union of workers actually present on ANY date in the range.
    // Restricting to the roster at periodEnd loses workers removed or
    // reassigned before the last day, along with their daily target totals.
    const rollup = await loadProductionPeriodSummary(
      companyId,
      query.periodStart,
      query.periodEnd,
      workers.map((worker) => worker.id)
    );
    const periodRows = workers.flatMap((worker) => {
      const total = rollup.get(worker.id);
      return total ? [productionPeriodRow(worker, total, workerGroupNames.get(worker.id)?.[0] ?? "")] : [];
    });
    res.setHeader("Cache-Control", "private, no-store");
    return {
      done: true as const,
      value: res.json({
        page: query.page,
        periodType: query.periodType,
        periodStart: query.periodStart,
        periodEnd: query.periodEnd,
        finalized: false,
        finalizedAt: null,
        rows: periodRows,
      }),
    };
  }
  return {
    done: false as const,
    companyId,
    query,
    closure,
    finalized,
    savedMap,
    workerGroupNames,
    productionLinkByWorker,
    includedWorkers,
  };
}

type PeriodWorker = Pick<
  typeof factoryWorkers.$inferSelect,
  "id" | "fullName" | "employeeCode" | "position" | "department" | "active"
>;

function productionPeriodRow(worker: PeriodWorker, total: ProductionPeriodWorker, groupName: string) {
  return {
    personType: "worker" as const,
    personId: worker.id,
    name: worker.fullName,
    code: worker.employeeCode,
    groupName,
    category: total.category || worker.position || worker.department || "",
    targetBales: total.targetBales,
    absentTargetBales: total.absentTargetBales,
    producedBales: total.producedBales,
    pendingBales: total.pendingBales,
    status: total.status,
    absentDays: total.absentDays,
    periodDays: total.days,
    missingTargetDays: total.missingTargetDays,
    notes: "",
    active: worker.active,
    // A link can change in the middle of the period; each day's unique
    // worker credits are already distributed, so don't collapse the period.
    linkGroupId: null,
    linkedWorkerIds: [],
    linkedWorkers: [],
  };
}
