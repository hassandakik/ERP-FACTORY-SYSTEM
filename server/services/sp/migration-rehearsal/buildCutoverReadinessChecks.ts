// Extracted from ./spMigrationCutoverReadiness.ts
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { getSuspenseReview } from "./spMigrationRehearsalCommon";
import { pn } from "./spMigrationRehearsalCommonHelpers";
import { resultRows, firstRow } from "../../../lib/queryResult";
import { resolveTargetLedgerAccount, resolveTargetLocation } from "./spMigrationCutoverReadinessHelpers";
import type { CutoverReadinessBlockerList, CutoverReadinessDeltaList } from "./spMigrationCutoverReadinessTypes";

/**
 * Step 1 of `buildCutoverReadiness`: the checks that follow the inventory
 * comparison (sales and container deltas, suspense and charge review,
 * unbalanced vouchers, profit opening, target live activity, POS mappings).
 * Pushes onto the caller's `blockers` and `deltas` in the original order and
 * returns the counts the readiness summary reports.
 */
export async function buildCutoverReadinessChecks(
  sourceId: number,
  targetId: number,
  blockers: CutoverReadinessBlockerList,
  deltas: CutoverReadinessDeltaList
) {
  const salesDeltaResult = await db.execute(sql`
    SELECT COUNT(*)::int AS count
    FROM vouchers v
    WHERE v.company_id = ${sourceId}
      AND v.voucher_type IN ('Sales', 'Sale')
      AND v.deleted_at IS NULL
      AND NOT EXISTS (
        SELECT 1
        FROM sp_migration_source_links l
        JOIN sp_migration_rehearsal_runs r ON r.id = l.run_id
        WHERE r.source_company_id = ${sourceId}
          AND r.target_company_id = ${targetId}
          AND r.status <> 'rolled_back'
          AND l.source_table = 'vouchers'
          AND l.source_id = v.id
          AND l.target_table = 'vouchers'
      )
      AND NOT EXISTS (
        SELECT 1 FROM vouchers tv
        WHERE tv.company_id = ${targetId}
          AND tv.voucher_number = LEFT('MIG-GC-' || v.voucher_number, 100)
      )
  `);
  const salesDeltaCount = pn(firstRow(salesDeltaResult)?.count);
  if (salesDeltaCount) {
    deltas.push({
      code: "SALES_DELTA",
      message: `${salesDeltaCount} sale voucher(s) require final migration.`,
      count: salesDeltaCount,
    });
  }

  const containerDeltaResult = await db.execute(sql`
    SELECT COUNT(*)::int AS count
    FROM containers c
    WHERE c.company_id = ${sourceId}
      AND NOT EXISTS (
        SELECT 1
        FROM sp_migration_source_links l
        JOIN sp_migration_rehearsal_runs r ON r.id = l.run_id
        WHERE r.source_company_id = ${sourceId}
          AND r.target_company_id = ${targetId}
          AND r.status <> 'rolled_back'
          AND l.source_table = 'containers'
          AND l.source_id = c.id
          AND l.target_table = 'sp_containers'
      )
  `);
  const containerDeltaCount = pn(firstRow(containerDeltaResult)?.count);
  if (containerDeltaCount) {
    deltas.push({
      code: "CONTAINER_DELTA",
      message: `${containerDeltaCount} container(s) require final migration.`,
      count: containerDeltaCount,
    });
  }

  const suspenseReview = await getSuspenseReview(sourceId, targetId);
  if (suspenseReview.count > 0) {
    blockers.push({
      code: "SUSPENSE_REVIEW_REQUIRED",
      message: `${suspenseReview.count} migrated accounting entry row(s) remain in Migration Suspense.`,
      count: suspenseReview.count,
    });
  }

  const chargeReviewResult = await db.execute(sql`
    SELECT
      COUNT(*) FILTER (WHERE m.review_status = 'review')::int AS review_count,
      COUNT(*) FILTER (WHERE m.review_status = 'unmapped')::int AS unmapped_count
    FROM sp_migration_container_charges m
    JOIN sp_migration_rehearsal_runs r ON r.id = m.run_id
    WHERE m.source_company_id = ${sourceId}
      AND m.target_company_id = ${targetId}
      AND r.status <> 'rolled_back'
  `);
  const chargeReview = pn(firstRow(chargeReviewResult)?.review_count);
  const chargeUnmapped = pn(firstRow(chargeReviewResult)?.unmapped_count);
  if (chargeReview || chargeUnmapped) {
    blockers.push({
      code: "CONTAINER_CHARGE_REVIEW_REQUIRED",
      message: `${chargeReview} charge mapping(s) need approval and ${chargeUnmapped} remain unmapped.`,
      count: chargeReview + chargeUnmapped,
    });
  }

  const unbalancedResult = await db.execute(sql`
    SELECT COUNT(*)::int AS count
    FROM (
      SELECT v.id
      FROM vouchers v
      JOIN voucher_entries e ON e.voucher_id = v.id
      WHERE v.company_id = ${targetId}
        AND v.source_module IN ('SP_MIGRATION', 'SP_MIGRATION_READONLY')
        AND v.deleted_at IS NULL
      GROUP BY v.id
      HAVING ABS(SUM(e.debit_amount::numeric) - SUM(e.credit_amount::numeric)) > 0.01
    ) unbalanced
  `);
  const unbalancedCount = pn(firstRow(unbalancedResult)?.count);
  if (unbalancedCount) {
    blockers.push({
      code: "UNBALANCED_MIGRATION_VOUCHERS",
      message: `${unbalancedCount} migrated voucher(s) are unbalanced.`,
      count: unbalancedCount,
    });
  }

  const profitOpeningResult = await db.execute(sql`
    SELECT COUNT(*)::int AS count
    FROM vouchers
    WHERE company_id = ${targetId}
      AND voucher_number LIKE 'GC-PROFIT-OPN-%'
      AND deleted_at IS NULL
  `);
  const profitOpeningCount = pn(firstRow(profitOpeningResult)?.count);
  if (!profitOpeningCount) {
    blockers.push({ code: "PROFIT_OPENING_MISSING", message: "Profit-share opening balance has not been posted." });
  }

  const targetLiveActivityResult = await db.execute(sql`
    SELECT
      (SELECT COUNT(*) FROM vouchers
       WHERE company_id = ${targetId}
         AND deleted_at IS NULL
         AND COALESCE(source_module, 'ERP') NOT IN ('SP_MIGRATION', 'SP_MIGRATION_READONLY'))::int AS voucher_count,
      (SELECT COUNT(*) FROM sp_sales WHERE company_id = ${targetId})::int AS sale_count,
      (SELECT COUNT(*) FROM sp_offloads WHERE company_id = ${targetId})::int AS offload_count
  `);
  const targetLive = firstRow(targetLiveActivityResult) ?? {};
  const targetLiveCount = pn(targetLive.voucher_count) + pn(targetLive.sale_count) + pn(targetLive.offload_count);
  if (targetLiveCount) {
    blockers.push({
      code: "TARGET_ALREADY_LIVE",
      message: `Target contains ${targetLiveCount} non-migration live transaction(s). Cutover cannot overwrite an active company.`,
      count: targetLiveCount,
    });
  }
  const posRoleResult = await db.execute(sql`
    SELECT id, user_id, assigned_location_id, cash_account_id
    FROM user_company_roles
    WHERE company_id = ${sourceId} AND role = 'POS'
  `);
  const unmappablePosUsers: string[] = [];
  for (const role of resultRows(posRoleResult)) {
    const resolveRoleAssignedLocationId = () => (role.assigned_location_id ? pn(role.assigned_location_id) : null);
    const location = await resolveTargetLocation(sourceId, targetId, resolveRoleAssignedLocationId());
    const resolveRoleCashAccountId = () => (role.cash_account_id ? pn(role.cash_account_id) : null);
    const cashAccount = await resolveTargetLedgerAccount(resolveRoleCashAccountId(), targetId);
    if (!location || !cashAccount) unmappablePosUsers.push(String(role.user_id));
  }
  if (unmappablePosUsers.length) {
    blockers.push({
      code: "POS_ASSIGNMENT_MAPPING_MISSING",
      message: `${unmappablePosUsers.length} POS user(s) have no safe target location/cash-account mapping.`,
      count: unmappablePosUsers.length,
    });
  }
  return {
    salesDeltaCount,
    containerDeltaCount,
    suspenseReview,
    chargeReview,
    chargeUnmapped,
    unbalancedCount,
    targetLiveCount,
    unmappablePosUsers,
  };
}
