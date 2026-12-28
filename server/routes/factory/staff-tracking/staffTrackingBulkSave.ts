// Extracted from ./registerStaffTrackingBulkRoute.ts (finalize totals and the staff tracking bulk save transaction).
import type { Request } from "express";
import { sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../../db";
import {
  type CategoryCaptureCarry,
  freezeProductionBonusCategoryEvidence,
} from "../../../services/factory/productionBonusCategoryCapture";
import { resultRows } from "../../../lib/queryResult";
import { sqlArray } from "../../../lib/sqlArray";
import { logAudit } from "../../../services/helpers/auditWriteAdapter";
import {
  loadPreviousDailyCarry,
  loadProducedByWorker,
} from "../../../services/factory/staff-tracking/factoryStaffTrackingQueries";
import type { validateStaffTrackingBulkRequest } from "./validateStaffTrackingBulkRequest";
import { lockCompany } from "../../../lib/companyLocks";

/** The validated bulk request. */
export type StaffTrackingBulk = Extract<Awaited<ReturnType<typeof validateStaffTrackingBulkRequest>>, { done: false }>;

/** The carry and bale total a finalize freezes; both null when not finalizing. */
type FinalizeState = { finalizeCarryFrom: CategoryCaptureCarry | null; finalizedSourceCount: number | null };

type EntryValues = ReturnType<typeof trackingEntryValues>;

function applyLinkedTeamOutput(bulk: StaffTrackingBulk, producedByWorker: Map<number, number>) {
  const { activeProductionLinks, normalizedRecords } = bulk;
  // Every linked worker displays the shared team output. The production
  // summary de-duplicates the link so the factory total is still counted once.
  for (const link of activeProductionLinks) {
    const teamProduced = link.members.reduce((sum, member) => sum + (producedByWorker.get(member.workerId) ?? 0), 0);
    const memberIds = new Set(link.members.map((member) => member.workerId));
    for (const row of normalizedRecords) {
      if (row.personType === "worker" && memberIds.has(row.personId)) {
        row.producedBales = teamProduced;
      }
    }
  }
}

/**
 * On finalize, replaces each worker's produced bales with the live production
 * count (linked workers share their team output) and returns what is frozen.
 */
export async function applyFinalizeProduction(bulk: StaffTrackingBulk): Promise<FinalizeState> {
  const { companyId, periodStart, periodEnd, finalize, normalizedRecords } = bulk;
  let finalizeCarryFrom: CategoryCaptureCarry | null = null;
  let finalizedSourceCount: number | null = null;
  if (finalize) {
    const finalizeWorkerIds = normalizedRecords.filter((row) => row.personType === "worker").map((row) => row.personId);
    const carryFrom = await loadPreviousDailyCarry(companyId, periodStart);
    finalizeCarryFrom = carryFrom;
    const producedByWorker = await loadProducedByWorker(
      companyId,
      periodStart,
      periodEnd,
      finalizeWorkerIds,
      carryFrom
    );
    finalizedSourceCount = [...producedByWorker.values()].reduce((total, count) => total + count, 0);
    for (const row of normalizedRecords) {
      if (row.personType === "worker") row.producedBales = producedByWorker.get(row.personId) ?? 0;
    }

    applyLinkedTeamOutput(bulk, producedByWorker);
  }
  return { finalizeCarryFrom, finalizedSourceCount };
}

export function trackingEntryValues(bulk: StaffTrackingBulk, req: Request) {
  const { companyId, page, periodType, periodStart, periodEnd, normalizedRecords } = bulk;
  return normalizedRecords.map(
    ({
      personType,
      personId,
      groupName,
      category,
      categoryOverridden,
      targetBales,
      targetBalesOverridden,
      producedBales,
      status,
      notes,
    }) => sql`(
          ${companyId}, ${page}, ${periodType}, ${periodStart}, ${periodEnd},
          ${personType}, ${personId}, ${groupName}, ${category}, ${categoryOverridden},
          ${targetBales}, ${targetBalesOverridden}, ${producedBales}, ${status}, ${notes},
          ${req.session.userId || null}, now()
        )`
  );
}

async function auditAttendanceApproval(tx: DbTransaction, bulk: StaffTrackingBulk, req: Request) {
  const { companyId, periodType, periodStart, periodEnd, attendanceApprover, normalizedRecords } = bulk;
  if (attendanceApprover) {
    await logAudit(
      {
        userId: String(req.session.userId || req.user?.id || ""),
        username: String((req.user as { username?: string } | undefined)?.username || req.session.userId || ""),
        companyId,
        action: "update",
        tableName: "factory_staff_tracking_entries",
        recordIdentifier: `attendance:${periodType}:${periodStart}:${periodEnd}`,
        changes: {
          approvedBy: { new: attendanceApprover.username },
          approvedByUserId: { new: attendanceApprover.id },
          authorizationMethod: { new: attendanceApprover.authorizationMethod },
          periodStart: { new: periodStart },
          periodEnd: { new: periodEnd },
          personIds: { new: normalizedRecords.map(({ personType, personId }) => `${personType}:${personId}`) },
        },
      },
      tx
    );
  }
}

async function assertProductionDayOpen(tx: DbTransaction, bulk: StaffTrackingBulk) {
  const { companyId, periodStart, periodEnd, finalize } = bulk;
  if (finalize) {
    // Serialize closing the production day with bonus approval/payment
    // (84023). An in-flight live bonus decision cannot race the immutable
    // finalized source at the same company.
    await lockCompany(tx, "productionBonus", companyId);
  }
  if (finalize || bulk.notesOnly) {
    // Recheck inside the serialized close transaction, not just before
    // calculating the daily matrix; conflicting closes must roll back.
    await lockCompany(tx, "weeklyBonusMethod", companyId);
    const locked = resultRows(
      await tx.execute(sql`
            SELECT 1 FROM factory_staff_tracking_period_closures
            WHERE company_id = ${companyId} AND page_type = 'production'
              AND period_type = 'daily' AND period_start = ${periodStart}::date
              AND period_end = ${periodEnd}::date LIMIT 1
          `)
    );
    if (locked.length) throw new Error("Production already finalized; category evidence is immutable");
  }
}

async function removeDroppedProductionWorkers(tx: DbTransaction, bulk: StaffTrackingBulk) {
  const { companyId, page, periodType, periodStart, periodEnd, normalizedRecords } = bulk;
  if (page === "production") {
    const currentWorkerIds = normalizedRecords.map((row) => row.personId);
    await tx.execute(sql`
            DELETE FROM factory_staff_tracking_entries
            WHERE company_id = ${companyId}
              AND page_type = ${page}
              AND period_type = ${periodType}
              AND period_start = ${periodStart}
              AND period_end = ${periodEnd}
              AND person_type = 'worker'
              AND NOT (person_id = ANY(${sqlArray(currentWorkerIds)}))
          `);
  }
}

async function upsertTrackingEntries(tx: DbTransaction, values: EntryValues, notesOnly: boolean) {
  // Target edits and close-day snapshots must never overwrite a concurrent note.
  const changes = notesOnly
    ? sql`notes = EXCLUDED.notes`
    : sql`group_name = EXCLUDED.group_name,
            category = EXCLUDED.category,
            category_overridden = EXCLUDED.category_overridden,
            target_bales = EXCLUDED.target_bales,
            target_overridden = EXCLUDED.target_overridden,
            produced_bales = EXCLUDED.produced_bales,
            status = EXCLUDED.status,
            notes = CASE WHEN EXCLUDED.page_type = 'production' AND EXCLUDED.period_type = 'daily'
              THEN factory_staff_tracking_entries.notes ELSE EXCLUDED.notes END`;
  await tx.execute(sql`
          INSERT INTO factory_staff_tracking_entries (
            company_id, page_type, period_type, period_start, period_end,
            person_type, person_id, group_name, category, category_overridden,
            target_bales, target_overridden, produced_bales, status, notes, created_by, updated_at
          ) VALUES ${sql.join(values, sql`, `)}
          ON CONFLICT (company_id, page_type, period_type, period_start, period_end, person_type, person_id)
          DO UPDATE SET ${changes}, updated_at = now()
        `);
}

async function closeProductionDay(tx: DbTransaction, bulk: StaffTrackingBulk, req: Request, state: FinalizeState) {
  const { companyId, page, periodType, periodStart, periodEnd, finalize, normalizedRecords } = bulk;
  const { finalizeCarryFrom, finalizedSourceCount } = state;
  if (finalize) {
    const frozenBales = await freezeProductionBonusCategoryEvidence(
      tx,
      companyId,
      periodStart,
      normalizedRecords.filter((row) => row.personType === "worker").map((row) => row.personId),
      String(req.session.userId || ""),
      finalizeCarryFrom
    );
    if (frozenBales !== finalizedSourceCount)
      throw new Error("Production changed while finalizing; bale category evidence and totals disagree");
    await tx.execute(sql`
            INSERT INTO factory_staff_tracking_period_closures (
              company_id, page_type, period_type, period_start, period_end, ended_by, ended_at
            ) VALUES (
              ${companyId}, ${page}, ${periodType}, ${periodStart}, ${periodEnd}, ${req.session.userId || null}, now()
            )
            ON CONFLICT (company_id, page_type, period_type, period_start, period_end) DO NOTHING
          `);
  }
}

/** Audit, close-day lock check, worker cleanup, upsert and close, in one transaction. */
export async function saveStaffTrackingBulk(bulk: StaffTrackingBulk, req: Request, state: FinalizeState) {
  const values = trackingEntryValues(bulk, req);

  await db.transaction(async (tx) => {
    await auditAttendanceApproval(tx, bulk, req);
    await assertProductionDayOpen(tx, bulk);
    if (!bulk.notesOnly) await removeDroppedProductionWorkers(tx, bulk);
    await upsertTrackingEntries(tx, values, bulk.notesOnly);
    await closeProductionDay(tx, bulk, req, state);
  });
}
