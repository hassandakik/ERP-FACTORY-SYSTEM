// Extracted from ./productionPositionPlannerRoutes.ts
import { sql } from "drizzle-orm";
import { db, type RawQueryRow } from "../../../db";
import { sqlArray } from "../../../lib/sqlArray";
import { calculateProductionBonusPreview } from "../../../services/factory/productionBonusPreview";
import { loadActiveProductionWorkerLinks } from "../../../services/factory/production-worker-links/productionWorkerLinks";
import {
  loadEffectivePositionSnapshots,
  loadSavedPositionSnapshots,
  mergeSnapshots,
  type PositionActualRow,
  type PlanRow,
} from "./productionPositionPlannerRoutesHelpers";

const ELIGIBLE_BALE_STATUSES = ["IN_STOCK", "SOLD", "RESERVED_FOR_ORDER", "DISPATCHED", "FINALIZED"] as const;

async function loadActuals(
  companyId: number,
  date: string
): Promise<{ actuals: Map<number, number>; unattributedBales: number }> {
  const actualResult = await db.execute<RawQueryRow<PositionActualRow>>(sql`
    SELECT a.production_position_id AS "positionId", COUNT(*)::integer AS "actualBales"
    FROM factory_bale_production_attributions a
    JOIN factory_bales b
      ON b.id = a.bale_id
     AND b.company_id = a.company_id
    WHERE a.company_id = ${companyId}
      AND a.stock_entry_date = ${date}::date
      AND a.production_position_id IS NOT NULL
      AND b.deleted_at IS NULL
      AND b.status = ANY(${sqlArray([...ELIGIBLE_BALE_STATUSES])})
    GROUP BY a.production_position_id
  `);
  const actuals = new Map<number, number>();
  for (const row of actualResult.rows) actuals.set(Number(row.positionId), Number(row.actualBales ?? 0));

  const unattributedResult = await db.execute<RawQueryRow<{ count: number }>>(sql`
    SELECT COUNT(*)::integer AS count
    FROM factory_bale_production_attributions a
    JOIN factory_bales b
      ON b.id = a.bale_id
     AND b.company_id = a.company_id
    WHERE a.company_id = ${companyId}
      AND a.stock_entry_date = ${date}::date
      AND a.worker_id IS NOT NULL
      AND a.production_position_id IS NULL
      AND b.deleted_at IS NULL
      AND b.status = ANY(${sqlArray([...ELIGIBLE_BALE_STATUSES])})
  `);
  const unattributedBales = Number(unattributedResult.rows[0]?.count ?? 0);
  return { actuals, unattributedBales };
}

export async function buildPlannerResponse(companyId: number, date: string) {
  const planResult = await db.execute<RawQueryRow<PlanRow>>(sql`
    SELECT id, plan_date, notes
    FROM factory_production_plans
    WHERE company_id = ${companyId} AND plan_date = ${date}::date
    LIMIT 1
  `);
  const planRow = planResult.rows[0] ?? null;
  const planId = planRow ? Number(planRow.id) : null;

  const [effective, saved, actualData, activeWorkerLinks] = await Promise.all([
    loadEffectivePositionSnapshots(companyId, date),
    planId ? loadSavedPositionSnapshots(planId, companyId) : Promise.resolve([]),
    loadActuals(companyId, date),
    loadActiveProductionWorkerLinks(companyId, date),
  ]);

  const snapshots = mergeSnapshots(saved, effective);
  const entries = snapshots.map((entry) => {
    const actualBales = actualData.actuals.get(entry.positionId) ?? 0;
    const memberIds = new Set(entry.members.map((member) => member.workerId));
    const linkedWorkerGroups = activeWorkerLinks
      .map((link) => link.members.map((member) => member.workerId).filter((workerId) => memberIds.has(workerId)))
      .filter((workerIds) => workerIds.length >= 2);
    const preview = calculateProductionBonusPreview({
      targetBales: entry.targetBales,
      actualBales,
      bonusPerExtraBale: entry.bonusPerExtraBale,
      bonusEnabled: entry.bonusEnabled,
      members: entry.members,
      ...(linkedWorkerGroups.length > 0 ? { linkedWorkerGroups } : {}),
    });
    return {
      ...entry,
      actualBales,
      memberCount: entry.members.length,
      extraBales: preview.extraBales,
      bonusPool: preview.bonusPool,
      perWorkerMin: preview.perWorkerMin,
      perWorkerMax: preview.perWorkerMax,
      allocations: preview.allocations,
      distributable: preview.distributable,
      targetMet: entry.targetBales > 0 && actualBales >= entry.targetBales,
    };
  });

  const summary = entries.reduce(
    (acc, entry) => {
      acc.totalTarget += entry.targetBales;
      acc.totalActual += entry.actualBales;
      acc.totalExtra += entry.extraBales;
      acc.totalBonusPool = Number((acc.totalBonusPool + entry.bonusPool).toFixed(2));
      return acc;
    },
    {
      totalTarget: 0,
      totalActual: 0,
      totalExtra: 0,
      totalBonusPool: 0,
      unattributedBales: actualData.unattributedBales,
    }
  );

  return {
    plan: planRow
      ? { id: planId, planDate: String(planRow.plan_date), notes: planRow.notes ?? "", saved: saved.length > 0 }
      : { id: null, planDate: date, notes: "", saved: false },
    entries,
    summary,
  };
}
