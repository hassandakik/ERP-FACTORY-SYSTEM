// Extracted from ./registerStaffTrackingReadRoutes.ts (the worker rows of the staff tracking page).
import { and, eq, inArray } from "drizzle-orm";
import { loadPendingProductionCredits } from "../../../services/factory/pendingProductionReporting";
import { db } from "../../../db";
import { factoryAttendance } from "@shared/schema";
import {
  loadProductionTargetDefaults,
  type ProductionTargetDefault,
} from "../../../services/factory/productionTargetDefaults";
import { isNew, type TrackingStatus } from "./factoryStaffTrackingValueHelpers";
import {
  loadPreviousDailyCarry,
  loadProducedByWorker,
} from "../../../services/factory/staff-tracking/factoryStaffTrackingQueries";
import type { loadStaffTrackingPage } from "./loadStaffTrackingPage";

type StaffTrackingPage = Extract<Awaited<ReturnType<typeof loadStaffTrackingPage>>, { done: false }>;
type TrackingQuery = StaffTrackingPage["query"];
type TrackingWorker = StaffTrackingPage["includedWorkers"][number];
type SavedRow = ReturnType<StaffTrackingPage["savedMap"]["get"]>;

/** The loaded page plus the attendance, production and default figures its worker rows are built from. */
type WorkerRowContext = StaffTrackingPage & {
  workerAttendance: Map<number, string>;
  producedByWorker: Map<number, number>;
  pendingByWorker: Map<number, number>;
  productionTargetDefaults: Map<number, ProductionTargetDefault>;
};

/** An open (not finalized) daily production sheet, where daily defaults apply. */
function isOpenDailyProduction(query: TrackingQuery, finalized: boolean) {
  return query.page === "production" && query.periodType === "daily" && !finalized;
}

/** Attendance status per worker on the day of a daily sheet (empty for other periods). */
async function loadDailyAttendance(page: StaffTrackingPage) {
  const { companyId, query, includedWorkers } = page;
  const workerAttendance = new Map<number, string>();
  if (query.periodType === "daily") {
    const workerIds = includedWorkers.map((worker) => worker.id);
    if (workerIds.length > 0) {
      const rows = await db
        .select({ workerId: factoryAttendance.workerId, status: factoryAttendance.status })
        .from(factoryAttendance)
        .where(
          and(
            eq(factoryAttendance.companyId, companyId),
            eq(factoryAttendance.attendanceDate, query.periodStart),
            inArray(factoryAttendance.workerId, workerIds)
          )
        );
      rows.forEach((row) => workerAttendance.set(row.workerId, row.status));
    }
  }
  return workerAttendance;
}

/** Bales produced per worker in an open production period (empty otherwise). */
async function loadOpenProducedBales(page: StaffTrackingPage) {
  const { companyId, query, finalized, includedWorkers } = page;
  let producedByWorker = new Map<number, number>();
  if (query.page === "production" && !finalized) {
    const carryFrom = query.periodType === "daily" ? await loadPreviousDailyCarry(companyId, query.periodStart) : null;
    producedByWorker = await loadProducedByWorker(
      companyId,
      query.periodStart,
      query.periodEnd,
      includedWorkers.map((worker) => worker.id),
      carryFrom
    );
  }
  return producedByWorker;
}

/** Loads the attendance, produced bales and (for an open daily production sheet) the target defaults. */
export async function loadWorkerRowContext(page: StaffTrackingPage): Promise<WorkerRowContext> {
  const { companyId, query, finalized } = page;
  const workerAttendance = await loadDailyAttendance(page);
  const producedByWorker = await loadOpenProducedBales(page);
  const pendingByWorker = new Map(
    query.page === "production"
      ? (await loadPendingProductionCredits(companyId, query.periodStart, query.periodEnd)).map((row) => [
          row.workerId,
          row.producedBales,
        ])
      : []
  );

  // Daily defaults are the template for every open production day. A saved
  // tracking row only replaces category or target when Edit Targets explicitly
  // marked that field as a day-specific override.
  const productionTargetDefaults =
    query.page === "production" && query.periodType === "daily" && !finalized
      ? await loadProductionTargetDefaults(companyId, query.periodStart)
      : new Map<number, ProductionTargetDefault>();
  return { ...page, workerAttendance, producedByWorker, pendingByWorker, productionTargetDefaults };
}

function workerDefaultStatus(worker: TrackingWorker, query: TrackingQuery, attendanceStatus: string | undefined) {
  const defaultStatus: TrackingStatus = isNew(worker.dateJoined, query.periodStart, query.periodEnd)
    ? "New"
    : attendanceStatus === "Absent"
      ? "Absent"
      : "Present";
  return defaultStatus;
}

function workerGroupName(context: WorkerRowContext, worker: TrackingWorker, savedRow: SavedRow) {
  const { query, finalized, workerGroupNames } = context;
  const currentGroupName = query.page === "attendance" ? "All Workers" : (workerGroupNames.get(worker.id)?.[0] ?? "");
  return finalized ? (savedRow?.groupName ?? currentGroupName) : currentGroupName;
}

function savedWorkerCategory(worker: TrackingWorker, savedRow: SavedRow) {
  return savedRow?.category ?? worker.position ?? worker.department ?? "";
}

function workerCategory(
  context: WorkerRowContext,
  worker: TrackingWorker,
  savedRow: SavedRow,
  productionDefault: ProductionTargetDefault | undefined
) {
  const { query, finalized } = context;
  const defaultCategory = productionDefault?.category ?? worker.position ?? worker.department ?? "";
  const categoryOverridden = isOpenDailyProduction(query, finalized) && savedRow?.categoryOverridden === true;
  const savedCategory = savedWorkerCategory(worker, savedRow);
  if (finalized) return { category: savedCategory, defaultCategory, categoryOverridden };
  if (query.page === "production" && query.periodType === "daily") {
    return {
      category: categoryOverridden ? (savedRow?.category ?? "") : defaultCategory,
      defaultCategory,
      categoryOverridden,
    };
  }
  return { category: savedCategory, defaultCategory, categoryOverridden };
}

function workerTargetBales(
  context: WorkerRowContext,
  savedRow: SavedRow,
  productionDefault: ProductionTargetDefault | undefined
) {
  const { query, finalized } = context;
  const savedTargetBales =
    savedRow?.targetBales === null || savedRow?.targetBales === undefined ? null : Number(savedRow.targetBales);
  const defaultTargetBales = isOpenDailyProduction(query, finalized) ? (productionDefault?.targetBales ?? null) : null;
  const targetBalesOverridden = isOpenDailyProduction(query, finalized) && savedRow?.targetBalesOverridden === true;
  let targetBales = savedTargetBales;
  if (!finalized && query.page === "production" && query.periodType === "daily" && !targetBalesOverridden) {
    targetBales = defaultTargetBales;
  }
  return { targetBales, defaultTargetBales, targetBalesOverridden };
}

function pendingWorkerOutput(context: WorkerRowContext, worker: TrackingWorker) {
  const link = context.productionLinkByWorker.get(worker.id);
  return link
    ? link.members.reduce((sum, member) => sum + (context.pendingByWorker.get(member.workerId) ?? 0), 0)
    : (context.pendingByWorker.get(worker.id) ?? 0);
}

function workerProducedBales(context: WorkerRowContext, worker: TrackingWorker, savedRow: SavedRow) {
  const { query, finalized, producedByWorker, productionLinkByWorker } = context;
  const productionLink = productionLinkByWorker.get(worker.id);
  if (query.page !== "production") {
    return savedRow?.producedBales === null || savedRow?.producedBales === undefined
      ? null
      : Number(savedRow.producedBales);
  }
  const pending = pendingWorkerOutput(context, worker);
  if (finalized) return Number(savedRow?.producedBales ?? 0) + pending;
  const linkedProducedBales = productionLink
    ? productionLink.members.reduce((sum, member) => sum + (producedByWorker.get(member.workerId) ?? 0), 0)
    : null;
  return (linkedProducedBales ?? producedByWorker.get(worker.id) ?? 0) + pending;
}

/** One worker's row of the tracking sheet: saved values when finalized, live defaults while open. */
export function buildStaffTrackingWorkerRow(context: WorkerRowContext, worker: TrackingWorker) {
  const { query, finalized, savedMap, workerAttendance, productionLinkByWorker, productionTargetDefaults } = context;
  const savedRow = savedMap.get(`worker:${worker.id}`);
  const defaultStatus = workerDefaultStatus(worker, query, workerAttendance.get(worker.id));
  const productionDefault = isOpenDailyProduction(query, finalized)
    ? productionTargetDefaults.get(worker.id)
    : undefined;
  const productionLink = productionLinkByWorker.get(worker.id);

  return {
    personType: "worker" as const,
    personId: worker.id,
    name: worker.fullName,
    code: worker.employeeCode,
    groupName: workerGroupName(context, worker, savedRow),
    ...workerCategory(context, worker, savedRow, productionDefault),
    ...workerTargetBales(context, savedRow, productionDefault),
    producedBales: workerProducedBales(context, worker, savedRow),
    ...(query.page === "production" ? { pendingBales: pendingWorkerOutput(context, worker) } : {}),
    status: query.page === "production" && !finalized ? defaultStatus : (savedRow?.status ?? defaultStatus),
    notes: savedRow?.notes ?? "",
    active: worker.active,
    linkGroupId: productionLink?.id ?? null,
    linkedWorkerIds: productionLink?.members.map((member) => member.workerId) ?? [],
    linkedWorkers: productionLink?.members ?? [],
  };
}
