import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { sqlArray } from "../../../lib/sqlArray";
import { loadStockItemMap } from "./spMigrationRehearsalCommon";
import { pn } from "./spMigrationRehearsalCommonHelpers";
import { resultRows } from "../../../lib/queryResult";
import { resolveTargetLocation } from "./spMigrationCutoverReadinessHelpers";
import { buildCutoverReadinessChecks } from "./buildCutoverReadinessChecks";
import type { CutoverReadiness } from "./spMigrationCutoverReadinessTypes";

export { resolveTargetLedgerAccount, resolveTargetLocation } from "./spMigrationCutoverReadinessHelpers";
export type {
  CutoverReadiness,
  CutoverReadinessStockDiff,
  CutoverReadinessUnmappedInventory,
  LocationMapRow,
} from "./spMigrationCutoverReadinessTypes";

const REQUIRED_SP_SUBTYPES = [
  "sp_goods_otw",
  "sp_otw_clearing",
  "sp_prepaid",
  "sp_stock",
  "sp_cost_clearing",
  "sp_pay_deduction_clearing",
  "sp_payable",
  "sp_sales",
  "sp_cogs",
  "sp_shared_charges",
  "sp_opnbal",
  "sp_prepaid_expenses",
  "sp_hadi_intercompany",
  "gc_our_profit_share",
  "gc_supplier_profit_share",
  "gc_accumulated_profit_clearing",
];

async function getCompletedActions(sourceId: number, targetId: number): Promise<Set<string>> {
  const result = await db.execute(sql`
    SELECT DISTINCT action
    FROM sp_migration_rehearsal_runs
    WHERE source_company_id = ${sourceId}
      AND target_company_id = ${targetId}
      AND status = 'completed'
  `);
  return new Set(resultRows(result).map((row) => String(row.action)));
}

// One read of the target company's inventory instead of one query per source
// row; (location_id, stock_item_id) is unique, so each key has at most one row.
async function loadTargetInventoryByItemLocation(targetId: number) {
  const result = await db.execute(sql`
    SELECT id, stock_item_id, location_id, quantity, average_rate, total_value
    FROM inventory
    WHERE company_id = ${targetId}
    ORDER BY id ASC
  `);
  const byKey = new Map<string, Record<string, unknown>>();
  for (const row of resultRows(result)) {
    const key = `${pn(row.stock_item_id)}:${pn(row.location_id)}`;
    if (!byKey.has(key)) byKey.set(key, row);
  }
  return byKey;
}

async function findMissingSpAccounts(targetId: number) {
  const missingAccountsResult = await db.execute(sql`
    SELECT required.sub_type
    FROM unnest(${sqlArray(REQUIRED_SP_SUBTYPES)}) AS required(sub_type)
    WHERE NOT EXISTS (
      SELECT 1 FROM ledger_accounts a
      WHERE a.company_id = ${targetId}
        AND a.sub_type = required.sub_type
        AND a.deleted_at IS NULL
    )
  `);
  return resultRows(missingAccountsResult);
}

export async function buildCutoverReadiness(sourceId: number, targetId: number): Promise<CutoverReadiness> {
  const blockers: Array<{ code: string; message: string; count?: number }> = [];
  const deltas: Array<{ code: string; message: string; count: number }> = [];

  const completed = await getCompletedActions(sourceId, targetId);
  const checkRequiredActions = () => {
    for (const action of ["gc_stock_master", "gc_stock_opening", "gc_sales_readonly", "gc_containers"]) {
      if (!completed.has(action)) {
        blockers.push({
          code: `MISSING_${action.toUpperCase()}`,
          message: `Required migration action ${action} is not complete.`,
        });
      }
    }
  };
  checkRequiredActions();

  const missingAccounts = await findMissingSpAccounts(targetId);
  if (missingAccounts.length) {
    blockers.push({
      code: "MISSING_TARGET_ACCOUNTS",
      message: `Target is missing required accounts: ${missingAccounts.map((row) => row.sub_type).join(", ")}.`,
      count: missingAccounts.length,
    });
  }

  const stockItemMap = await loadStockItemMap(sourceId, targetId);
  const sourceInventoryResult = await db.execute(sql`
    SELECT id, stock_item_id, location_id, quantity, average_rate, total_value
    FROM inventory
    WHERE company_id = ${sourceId}
    ORDER BY id ASC
  `);
  const sourceInventory = resultRows(sourceInventoryResult);
  const targetInventory = await loadTargetInventoryByItemLocation(targetId);
  const stockDiffs = [];
  const unmappedInventory = [];

  for (const sourceRow of sourceInventory) {
    const targetStockItemId = stockItemMap.get(pn(sourceRow.stock_item_id));
    const locationMap = await resolveTargetLocation(
      sourceId,
      targetId,
      sourceRow.location_id ? pn(sourceRow.location_id) : null
    );
    if (!targetStockItemId || !locationMap) {
      const recordUnmappedInventory = () => ({
        sourceInventoryId: pn(sourceRow.id),
        sourceStockItemId: pn(sourceRow.stock_item_id),
        sourceLocationId: sourceRow.location_id ? pn(sourceRow.location_id) : null,
        missing: !targetStockItemId ? "stock_item" : "location",
      });
      const unmappedInventoryRow = recordUnmappedInventory();
      if (unmappedInventoryRow) unmappedInventory.push(unmappedInventoryRow);
      continue;
    }

    const targetRow = targetInventory.get(`${targetStockItemId}:${locationMap.targetLocationId}`);
    const sourceQty = pn(sourceRow.quantity);
    const sourceRate = pn(sourceRow.average_rate);
    const targetQty = pn(targetRow?.quantity);
    const targetRate = pn(targetRow?.average_rate);
    const checkQuantity = () => {
      if (Math.abs(sourceQty - targetQty) > 0.0001 || Math.abs(sourceRate - targetRate) > 0.0001) {
        return {
          sourceInventoryId: pn(sourceRow.id),
          targetInventoryId: targetRow ? pn(targetRow.id) : null,
          sourceStockItemId: pn(sourceRow.stock_item_id),
          targetStockItemId,
          sourceLocationId: sourceRow.location_id ? pn(sourceRow.location_id) : null,
          targetLocationId: locationMap.targetLocationId,
          sourceQty,
          targetQty,
          sourceRate,
          targetRate,
        };
      }
    };
    const stockDiffsRow = checkQuantity();
    if (stockDiffsRow) stockDiffs.push(stockDiffsRow);
  }

  if (unmappedInventory.length) {
    blockers.push({
      code: "UNMAPPED_INVENTORY",
      message: `${unmappedInventory.length} source inventory row(s) have no safe target stock-item/location mapping.`,
      count: unmappedInventory.length,
    });
  }
  if (stockDiffs.length) {
    deltas.push({
      code: "STOCK_DELTA",
      message: `${stockDiffs.length} inventory row(s) require final quantity/rate synchronization.`,
      count: stockDiffs.length,
    });
  }

  const {
    salesDeltaCount,
    containerDeltaCount,
    suspenseReview,
    chargeReview,
    chargeUnmapped,
    unbalancedCount,
    targetLiveCount,
    unmappablePosUsers,
  } = await buildCutoverReadinessChecks(sourceId, targetId, blockers, deltas);

  return {
    sourceCompanyId: sourceId,
    targetCompanyId: targetId,
    canPrepare: blockers.length === 0,
    canFinalize: blockers.length === 0 && deltas.length === 0,
    blockers,
    deltas,
    counts: {
      sourceInventoryRows: sourceInventory.length,
      stockDiffs: stockDiffs.length,
      unmappedInventory: unmappedInventory.length,
      salesDelta: salesDeltaCount,
      containerDelta: containerDeltaCount,
      suspenseEntries: suspenseReview.count,
      chargeReview,
      chargeUnmapped,
      unbalancedVouchers: unbalancedCount,
      targetLiveActivity: targetLiveCount,
      unmappablePosUsers: unmappablePosUsers.length,
    },
    stockDiffs: stockDiffs.slice(0, 200),
    unmappedInventory: unmappedInventory.slice(0, 200),
  };
}
