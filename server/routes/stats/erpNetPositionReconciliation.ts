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

  // Use the posted expense entries, not an estimate based on today's container charges.
  // Charge vouchers may be dated after the actual receipt. Both cutoffs are respected.
  const linkedReceipts = periodicInventory
    ? await db.execute(sql`
    WITH receipts AS (
      SELECT r.id, r.trade_id, r.landed_cost, r.local_charge_total,
             SUM(m.value_delta) FILTER (WHERE m.source_type IN ('linked-periodic-original','intercompany-receipt-settlement')) AS actual,
             COALESCE(SUM(m.value_delta) FILTER (WHERE m.source_type='intercompany-periodic-stock-hold'),0) AS hold
      FROM intercompany_destination_receipts r
      JOIN inventory_value_movements m ON m.company_id=r.destination_company_id
        AND m.source_id=r.id::text AND m.movement_date<=${asOf}::date
        AND m.source_type IN ('linked-periodic-original','intercompany-receipt-settlement','intercompany-periodic-stock-hold')
      WHERE r.destination_company_id=${companyId} AND r.posting_date<=${asOf}::date
        AND r.accounting_basis='historical-periodic'
        AND NOT EXISTS (
          SELECT 1 FROM intercompany_audit_events rev
          WHERE rev.event_type='intercompany-linked-receipt-reversed'
            AND rev.event_key='ic-linked-receipt-reversed:'||r.id
            AND CASE WHEN pg_input_is_valid(rev.payload->>'postingDate','date')
              THEN (rev.payload->>'postingDate')::date END<=${asOf}::date
        )
      GROUP BY r.id,r.trade_id,r.landed_cost,r.local_charge_total
    ), active_receipts AS (
      SELECT * FROM receipts WHERE actual IS NOT NULL AND hold=0
    ), charge_ids AS (
      SELECT DISTINCT q.voucher_id FROM intercompany_receipt_local_charge_vouchers q
      JOIN active_receipts r ON r.trade_id=q.trade_id
      WHERE q.destination_company_id=${companyId}
    )
    SELECT COALESCE((SELECT SUM(actual-landed_cost-COALESCE(local_charge_total,0)) FROM active_receipts),0)::text AS variance,
      COALESCE((SELECT SUM(COALESCE(e.base_debit_amount,e.debit_amount)-COALESCE(e.base_credit_amount,e.credit_amount))
        FROM charge_ids q JOIN vouchers v ON v.id=q.voucher_id AND v.company_id=${companyId}
        JOIN voucher_entries e ON e.voucher_id=v.id AND e.company_id=v.company_id
        WHERE v.optional=false AND v.deleted_at IS NULL AND COALESCE(v.effective_date,v.voucher_date)<=${asOf}::date
          AND ${
            expenseAccountIds.length
              ? sql`e.ledger_account_id IN (${sql.join(
                  expenseAccountIds.map((id) => sql`${id}`),
                  sql`, `
                )})`
              : sql`false`
          }),0)::text AS charges
  `)
    : null;
  const linked = linkedReceipts?.rows[0];
  const correctionExpensePredicate = expenseAccountIds.length
    ? sql`(payload->>'expenseAccountId')::int IN (${sql.join(
        expenseAccountIds.map((id) => sql`${id}`),
        sql`, `
      )})`
    : sql`false`;
  const purchasesPredicate = expenseAccountIds.length
    ? sql`(payload->>'purchasesAccountId')::int IN (${sql.join(
        expenseAccountIds.map((id) => sql`${id}`),
        sql`, `
      )})`
    : sql`false`;
  // Net Position moves by funding/payable less revalued stock. When the
  // posted expense is outside the operating expenses the whole difference is
  // the share that already left stock (sold, or returned to the supplier).
  const costCorrections = periodicInventory
    ? await db.execute(sql`SELECT COALESCE(SUM(CASE
    WHEN source_kind='container-charge' THEN CASE WHEN ${correctionExpensePredicate} THEN (payload->>'stockDelta')::numeric
      ELSE -((payload->>'soldDelta')::numeric+COALESCE((payload->>'returnedDelta')::numeric,0)) END
    ELSE CASE WHEN ${purchasesPredicate} THEN (payload->>'stockDelta')::numeric ELSE -(payload->>'soldDelta')::numeric END END),0)::text AS effect
    FROM erp_management_source_revisions WHERE company_id=${companyId} AND source_kind IN ('container-charge','container-line') AND posting_date<=${asOf}::date AND payload->>'periodic'='true'`)
    : null;
  // Same records and cutoff as the canonical Worker Advances line.
  const advanceDeductions = await db.execute(sql`
    SELECT COALESCE(SUM(GREATEST(sa.amount-COALESCE(d.deducted,0),0)-sa.amount),0)::text AS effect
    FROM salary_advances sa
    JOIN employees e ON e.id=sa.employee_id AND e.company_id=sa.company_id AND e.employee_type='Worker'
    LEFT JOIN vouchers v ON v.id=sa.voucher_id AND v.company_id=sa.company_id AND v.deleted_at IS NULL AND v.optional=false
      AND COALESCE(v.effective_date,v.voucher_date)<=${asOf}::date
    LEFT JOIN LATERAL (SELECT SUM(x.deduction_amount) AS deducted FROM salary_advance_deductions x
      WHERE x.salary_advance_id=sa.id AND x.created_at::date<=${asOf}::date) d ON true
    WHERE sa.company_id=${companyId} AND (sa.is_opening_balance=true OR v.id IS NOT NULL) AND sa.advance_date<=${asOf}::date`);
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
    containerCostCorrectionEffect: roundCents(String(costCorrections?.rows[0]?.effect ?? 0)),
    advanceDeductionEffect: roundCents(String(advanceDeductions.rows[0]?.effect ?? 0)),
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
