// Batched reads for verifyContainers: every linked target row is loaded with
// one query per table instead of several queries per container.
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { sqlArray } from "../../../lib/sqlArray";
import { resultRows } from "../../../lib/queryResult";
import { pn } from "./spMigrationRehearsalCommonHelpers";

type Row = Record<string, unknown>;

export type LinkedContainerRows = {
  targetsById: Map<number, Row>;
  posByContainer: Map<number, Row>;
  targetLinesByContainer: Map<number, number[]>;
  trackedIds: Set<number>;
  activeVoucherIds: Set<number>;
};

function linkedPairs(sourceContainers: Row[], linkMap: Map<number, number>) {
  const sourceIds: number[] = [];
  const targetIds: number[] = [];
  for (const row of sourceContainers) {
    const targetContainerId = linkMap.get(pn(row.id));
    if (!targetContainerId) continue;
    sourceIds.push(pn(row.id));
    targetIds.push(targetContainerId);
  }
  return { sourceIds, targetIds };
}

async function loadTargets(targetId: number, targetIds: number[]): Promise<Map<number, Row>> {
  const result = await db.execute(sql`
    SELECT * FROM sp_containers WHERE company_id = ${targetId} AND id = ANY(${sqlArray(targetIds)})
  `);
  return new Map(resultRows(result).map((row) => [pn(row.id), row]));
}

/** The latest purchase order per source container (highest id). */
async function loadLatestPurchaseOrders(sourceIds: number[]): Promise<Map<number, Row>> {
  const result = await db.execute(sql`
    SELECT DISTINCT ON (container_id) container_id, id, po_number, items_total, freight
    FROM purchase_orders WHERE container_id = ANY(${sqlArray(sourceIds)})
    ORDER BY container_id, id DESC
  `);
  return new Map(resultRows(result).map((row) => [pn(row.container_id), row]));
}

/** Target line ids per target container, in id order; every container gets an entry. */
async function loadTargetLines(targetId: number, targetIds: number[]): Promise<Map<number, number[]>> {
  const byContainer = new Map<number, number[]>(targetIds.map((id) => [id, []]));
  const result = await db.execute(sql`
    SELECT id, container_id FROM sp_container_lines
    WHERE company_id = ${targetId} AND container_id = ANY(${sqlArray(targetIds)})
    ORDER BY id ASC
  `);
  for (const row of resultRows(result)) byContainer.get(pn(row.container_id))?.push(pn(row.id));
  return byContainer;
}

async function loadTrackedLineIds(sourceId: number, targetId: number, lineIds: number[]): Promise<Set<number>> {
  if (!lineIds.length) return new Set();
  const result = await db.execute(sql`
    SELECT DISTINCT rr.row_id
    FROM sp_migration_run_rows rr
    JOIN sp_migration_rehearsal_runs r ON r.id = rr.run_id
    WHERE rr.table_name = 'sp_container_lines'
      AND r.source_company_id = ${sourceId}
      AND r.target_company_id = ${targetId}
      AND r.status <> 'rolled_back'
      AND rr.row_id = ANY(${sqlArray(lineIds)})
  `);
  return new Set(resultRows(result).map((row) => pn(row.row_id)));
}

async function loadActiveVoucherIds(targetId: number, targets: Iterable<Row>): Promise<Set<number>> {
  const voucherIds = [...targets].map((row) => pn(row.goods_otw_voucher_id)).filter((id) => id > 0);
  if (!voucherIds.length) return new Set();
  const result = await db.execute(sql`
    SELECT id FROM vouchers
    WHERE id = ANY(${sqlArray(voucherIds)}) AND company_id = ${targetId} AND deleted_at IS NULL
  `);
  return new Set(resultRows(result).map((row) => pn(row.id)));
}

export async function loadLinkedContainerRows(
  sourceId: number,
  targetId: number,
  sourceContainers: Row[],
  linkMap: Map<number, number>
): Promise<LinkedContainerRows> {
  const { sourceIds, targetIds } = linkedPairs(sourceContainers, linkMap);
  if (!targetIds.length) {
    return {
      targetsById: new Map(),
      posByContainer: new Map(),
      targetLinesByContainer: new Map(),
      trackedIds: new Set(),
      activeVoucherIds: new Set(),
    };
  }
  const targetsById = await loadTargets(targetId, targetIds);
  const posByContainer = await loadLatestPurchaseOrders(sourceIds);
  const targetLinesByContainer = await loadTargetLines(targetId, targetIds);
  const trackedIds = await loadTrackedLineIds(sourceId, targetId, [...targetLinesByContainer.values()].flat());
  const activeVoucherIds = await loadActiveVoucherIds(targetId, targetsById.values());
  return { targetsById, posByContainer, targetLinesByContainer, trackedIds, activeVoucherIds };
}
