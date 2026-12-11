import { readLinkedReceiptCapitalizationEvidence } from "../../services/accounting/integrity/linkedReceiptCapitalizationEvidence";
import { readJnahPendingSupplierOpening } from "./jnahPendingSupplierOpening";
import { stockMixingCtes } from "./stockMixingPeriod";
import { readErpInventoryCostBasis } from "./erpInventoryCostBasis";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { roundCents } from "../../lib/money";
import type { ErpNetPositionReconciliation } from "@shared/erpNetPositionReconciliation";

/**
 * Read the current, posted sale and mixing evidence for the same company and
 * effective-date cutoff as Net Position. The inventory mirror journal is
 * intentionally excluded: it is the other side of the same stock movement.
 * Exact persisted movement values take priority; old document values are
 * explicitly marked as legacy. No stock or accounting mutation occurs here.
 */
export async function readErpNetPositionReconciliation(
  companyId: number,
  asOf: string,
  periodicInventory: boolean,
  isLive: boolean,
  expenseAccountIds: readonly number[] = []
): Promise<ErpNetPositionReconciliation> {
  const result = await db.execute(sql`
    WITH posted AS (
      SELECT id, voucher_type FROM vouchers
      WHERE company_id = ${companyId} AND optional = false AND deleted_at IS NULL
        AND COALESCE(effective_date, voucher_date) <= ${asOf}::date
    ), sales AS (
      SELECT COALESCE(SUM(si.total_sales), 0) AS revenue,
             COALESCE(SUM(si.total_cost), 0) AS cost,
             COALESCE(SUM(COALESCE(si.value_moved, si.total_cost)), 0) AS inventory_cost
      FROM posted v
      JOIN sales_items si ON si.voucher_id = v.id
      JOIN stock_items s ON s.id = si.stock_item_id AND s.company_id = ${companyId}
    ), ${stockMixingCtes(companyId)}
    SELECT sales.revenue::text, sales.cost::text, sales.inventory_cost::text, mixing.* FROM sales CROSS JOIN mixing
  `);
  const row = result.rows[0] as
    | {
        revenue: string;
        cost: string;
        inventory_cost: string;
        value: string;
        posted_value: string;
        voucher_count: number;
        legacy_count: number;
        missing_count: number;
      }
    | undefined;
  if (!row) throw new Error("ERP net position reconciliation source unavailable");

  const linked = periodicInventory
    ? await readLinkedReceiptCapitalizationEvidence(companyId, asOf, expenseAccountIds)
    : undefined;
  // A retired PO voucher can leave a live offload without the purchase
  // document. This is an evidence warning, never a guessed payable.
  const coverage = isLive
    ? await db.execute(sql`
    SELECT COUNT(*)::int AS missing
    FROM purchase_orders p
    JOIN containers c ON c.id = p.container_id AND c.company_id = p.company_id
    LEFT JOIN vouchers v ON v.id = p.voucher_id AND v.company_id = p.company_id
    WHERE p.company_id = ${companyId} AND c.deleted_at IS NULL
      AND EXISTS (SELECT 1 FROM container_offloads o WHERE o.container_id = c.id AND o.optional = false)
      AND (v.id IS NULL OR v.deleted_at IS NOT NULL OR v.optional = true)
  `)
    : null;
  const costBasis =
    isLive && periodicInventory
      ? await readErpInventoryCostBasis(companyId, asOf)
      : { inventoryCostBasisDifference: null, inventoryQuantityMismatchCount: null };
  const unpostedSupplierOpeningDifference =
    isLive && periodicInventory ? await readJnahPendingSupplierOpening(companyId) : null;
  return {
    ...costBasis,
    unpostedSupplierOpeningDifference,
    periodicInventory,
    salesRevenue: roundCents(row.revenue),
    salesCost: roundCents(row.cost),
    salesInventoryCost: roundCents(row.inventory_cost),
    capitalizedReceiptCharges: roundCents(String(linked?.charges ?? 0)),
    linkedReceiptValuationDifference: roundCents(String(linked?.variance ?? 0)),
    stockMixingAdjustment: roundCents(row.value),
    postedMixingAdjustment: roundCents(row.posted_value),
    mixingVoucherCount: Number(row.voucher_count),
    legacyMixingLineCount: Number(row.legacy_count),
    missingMixingDocumentCount: Number(row.missing_count),
    offloadedUnpostedPurchaseCount: coverage ? Number(coverage.rows[0]?.missing ?? 0) : null,
  };
}
