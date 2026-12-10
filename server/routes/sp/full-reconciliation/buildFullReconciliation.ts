// Extracted from ./spFullReconciliationRoutes.ts to keep that module under the source-size cap.
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { collectFullReconciliationChecks } from "./collectFullReconciliationChecks";

/**
 * Every accounting surface compares totals derived from different rows, tables,
 * or source-document paths. A surface is not allowed to compare a formula with
 * itself and call that reconciliation.
 */
export async function buildFullReconciliation(companyId: number) {
  const [
    stock,
    inventory,
    otw,
    otwAsset,
    otwClearing,
    payable,
    payableCounterparty,
    saleRegister,
    saleVoucherCredits,
    statements,
    statementCounterparty,
    profit,
    saleVoucherHeaders,
    splits,
    openings,
    openingVouchers,
    containers,
    offloadCosts,
    prepaid,
    prepaidPosted,
    parentAgent,
    parentAgentPosted,
  ] = await Promise.all([
    // SP lot ledger: what is still on hand, at SP's own final unit cost.
    db.execute(sql`
        SELECT COALESCE(SUM(qty_remaining::numeric), 0) qty,
               COALESCE(SUM(qty_remaining::numeric * final_unit_cost_usd::numeric), 0) value
        FROM sp_stock_movements
        WHERE company_id = ${companyId}
          AND COALESCE(source_type, 'offload') NOT IN ('reversed_offload', 'offload_reversed')
      `),
    // ERP inventory for the stock items touched by SP.
    db.execute(sql`
        SELECT COALESCE(SUM(i.quantity::numeric), 0) qty,
               COALESCE(SUM(i.total_value::numeric), 0) value
        FROM inventory i
        WHERE i.company_id = ${companyId}
          AND EXISTS (
            SELECT 1 FROM sp_stock_movements sm
            WHERE sm.company_id = ${companyId} AND sm.stock_item_id = i.stock_item_id
          )
      `),
    // Goods in transit per the container register.
    db.execute(sql`
        SELECT COALESCE(SUM(c.invoice_total_usd::numeric), 0) container_total,
               COALESCE(SUM(CASE WHEN c.status = 'open' THEN c.invoice_total_usd::numeric ELSE 0 END), 0) open_total,
               COALESCE(SUM(CASE WHEN c.status = 'cancelled' THEN c.invoice_total_usd::numeric ELSE 0 END), 0) cancelled_total
        FROM sp_containers c WHERE c.company_id = ${companyId}
      `),
    // Goods in transit per the general ledger.
    db.execute(sql`
        SELECT COALESCE(SUM(ve.debit_amount::numeric - ve.credit_amount::numeric), 0) balance
        FROM voucher_entries ve
        JOIN vouchers v ON v.id = ve.voucher_id AND v.deleted_at IS NULL
        JOIN ledger_accounts la ON la.id = ve.ledger_account_id AND la.deleted_at IS NULL
        WHERE v.company_id = ${companyId} AND la.sub_type = 'sp_goods_otw'
      `),
    // Liability leg posted opposite Goods OTW.
    db.execute(sql`
        SELECT COALESCE(SUM(ve.credit_amount::numeric - ve.debit_amount::numeric), 0) balance
        FROM voucher_entries ve
        JOIN vouchers v ON v.id = ve.voucher_id AND v.deleted_at IS NULL
        JOIN ledger_accounts la ON la.id = ve.ledger_account_id AND la.deleted_at IS NULL
        WHERE v.company_id = ${companyId} AND la.sub_type = 'sp_otw_clearing'
      `),
    // Complete Supplier Cash Payable control balance, including both credits and payments/debits.
    db.execute(sql`
        SELECT COALESCE(SUM(ve.credit_amount::numeric - ve.debit_amount::numeric), 0) balance
        FROM voucher_entries ve
        JOIN vouchers v ON v.id = ve.voucher_id AND v.deleted_at IS NULL
        JOIN ledger_accounts la ON la.id = ve.ledger_account_id AND la.sub_type = 'sp_payable' AND la.deleted_at IS NULL
        WHERE v.company_id = ${companyId}
      `),
    // Independently derive the same payable balance from every *other* line on
    // vouchers that touch sp_payable. Balanced vouchers require the counterparty
    // net debit to equal the payable's credit-normal balance.
    db.execute(sql`
        SELECT COALESCE(SUM(ve.debit_amount::numeric - ve.credit_amount::numeric), 0) balance
        FROM voucher_entries ve
        JOIN vouchers v ON v.id = ve.voucher_id AND v.deleted_at IS NULL
        LEFT JOIN ledger_accounts la ON la.id = ve.ledger_account_id AND la.deleted_at IS NULL
        WHERE v.company_id = ${companyId}
          AND COALESCE(la.sub_type, '') <> 'sp_payable'
          AND EXISTS (
            SELECT 1
            FROM voucher_entries pe
            JOIN ledger_accounts pla ON pla.id = pe.ledger_account_id AND pla.deleted_at IS NULL
            WHERE pe.voucher_id = v.id AND pla.sub_type = 'sp_payable'
          )
      `),
    // Source-document total for SP sales.
    db.execute(sql`
        SELECT COALESCE(SUM(total_sale_price_usd::numeric), 0) register_total,
               COUNT(*) sale_count
        FROM sp_sales
        WHERE company_id = ${companyId} AND status = 'posted' AND voucher_id IS NOT NULL
      `),
    // Ledger credits restricted to exactly the posted SP sale vouchers.
    db.execute(sql`
        SELECT COALESCE(SUM(ve.credit_amount::numeric), 0) credited
        FROM voucher_entries ve
        JOIN vouchers v ON v.id = ve.voucher_id AND v.deleted_at IS NULL
        JOIN ledger_accounts la ON la.id = ve.ledger_account_id AND la.sub_type = 'sp_payable' AND la.deleted_at IS NULL
        WHERE v.company_id = ${companyId}
          AND v.id IN (
            SELECT voucher_id FROM sp_sales
            WHERE company_id = ${companyId} AND status = 'posted' AND voucher_id IS NOT NULL
          )
      `),
    // Supplier statement side: entries explicitly tagged to a supplier.
    db.execute(sql`
        SELECT COALESCE(SUM(ve.credit_amount::numeric - ve.debit_amount::numeric), 0) balance,
               COUNT(DISTINCT ve.supplier_id) supplier_count
        FROM voucher_entries ve
        JOIN vouchers v ON v.id = ve.voucher_id AND v.deleted_at IS NULL
        WHERE v.company_id = ${companyId} AND ve.supplier_id IS NOT NULL
      `),
    // Counterparty side of those same supplier-tagged vouchers. This is derived
    // from different rows, so a missing/altered supplier statement line can fail.
    db.execute(sql`
        SELECT COALESCE(SUM(ve.debit_amount::numeric - ve.credit_amount::numeric), 0) balance
        FROM voucher_entries ve
        JOIN vouchers v ON v.id = ve.voucher_id AND v.deleted_at IS NULL
        WHERE v.company_id = ${companyId}
          AND ve.supplier_id IS NULL
          AND EXISTS (
            SELECT 1 FROM voucher_entries se
            WHERE se.voucher_id = v.id AND se.supplier_id IS NOT NULL
          )
      `),
    // Sales-item revenue/cost is intentionally isolated from voucher headers.
    db.execute(sql`
        SELECT COALESCE(SUM(si.total_sales::numeric), 0) revenue,
               COALESCE(SUM(si.total_cost::numeric), 0) cogs,
               COALESCE(SUM(si.total_sales::numeric - si.total_cost::numeric), 0) gross_profit
        FROM sales_items si
        JOIN vouchers v ON v.id = si.voucher_id
        WHERE v.company_id = ${companyId} AND v.voucher_type = 'Sales' AND v.deleted_at IS NULL
      `),
    // Each Sales voucher header is counted once, regardless of how many item
    // lines it owns. The previous joined SUM(v.total_amount) multiplied headers.
    db.execute(sql`
        SELECT COALESCE(SUM(v.total_amount::numeric), 0) voucher_total
        FROM vouchers v
        WHERE v.company_id = ${companyId}
          AND v.voucher_type = 'Sales'
          AND v.deleted_at IS NULL
          AND EXISTS (SELECT 1 FROM sales_items si WHERE si.voucher_id = v.id)
      `),
    db.execute(sql`
        SELECT COALESCE(SUM(gross_profit::numeric), 0) gross_profit,
               COALESCE(SUM(total_revenue::numeric - total_cogs::numeric - total_shared_charges::numeric), 0) recomputed,
               COALESCE(SUM(our_share::numeric + supplier_share::numeric), 0) allocated,
               COUNT(*) split_count
        FROM sp_profit_splits WHERE company_id = ${companyId}
      `),
    // Opening stock per the movement ledger. Writers stamp source_type 'opening'.
    db.execute(sql`
        SELECT COALESCE(SUM(qty_in::numeric * final_unit_cost_usd::numeric), 0) opening_value,
               COALESCE(SUM(qty_in::numeric), 0) opening_qty
        FROM sp_stock_movements
        WHERE company_id = ${companyId} AND source_type = 'opening'
      `),
    // Opening stock per the vouchers it posted (SP-OPNSTK-{movementId}-{ts}).
    db.execute(sql`
        SELECT COALESCE(SUM(v.total_amount::numeric), 0) voucher_total
        FROM vouchers v
        WHERE v.company_id = ${companyId}
          AND v.source_module = 'SP'
          AND v.deleted_at IS NULL
          AND v.voucher_number LIKE 'SP-OPNSTK-%'
      `),
    db.execute(sql`
        SELECT COUNT(*) active_offload_count,
               COUNT(*) FILTER (WHERE c.status <> 'offloaded') status_mismatches
        FROM sp_offloads o JOIN sp_containers c ON c.id = o.container_id AND c.company_id = o.company_id
        WHERE o.company_id = ${companyId}
      `),
    // Offload cost as recorded against its independently recomputed components.
    db.execute(sql`
        SELECT COALESCE(SUM(o.total_final_cost_usd::numeric), 0) recorded_cost,
               COALESCE(SUM(o.total_qty::numeric), 0) active_offload_qty,
               COALESCE(SUM(
                 COALESCE(lines.base_cost, 0) * (1 - COALESCE(c.discount_pct::numeric, 0) / 100)
                 + COALESCE(charges.charge_cost, 0)
               ), 0) recomputed_cost
        FROM sp_offloads o
        JOIN sp_containers c ON c.id = o.container_id AND c.company_id = o.company_id
        LEFT JOIN LATERAL (
          SELECT SUM(cl.qty::numeric * cl.unit_rate_usd::numeric) AS base_cost
          FROM sp_container_lines cl
          WHERE cl.container_id = o.container_id
        ) lines ON true
        LEFT JOIN LATERAL (
          SELECT SUM(oc.amount_usd::numeric) AS charge_cost
          FROM sp_offload_charges oc
          WHERE oc.offload_id = o.id
        ) charges ON true
        WHERE o.company_id = ${companyId}
      `),
    // Prepaid operational register.
    db.execute(sql`
        SELECT COALESCE(SUM(amount_paid_usd::numeric), 0) paid,
               COALESCE(SUM(amount_used_usd::numeric), 0) used,
               COALESCE(SUM(amount_paid_usd::numeric - amount_used_usd::numeric), 0) balance,
               COUNT(*) FILTER (WHERE amount_used_usd::numeric < 0 OR amount_used_usd::numeric > amount_paid_usd::numeric) invalid_count
        FROM sp_prepaid_charges WHERE company_id = ${companyId}
      `),
    // Independent accounting evidence for prepaid paid/used amounts. Paid comes
    // from debit entries on each linked prepaid voucher (and therefore supports a
    // permitted custom debit account); used comes from credits to the canonical
    // sp_prepaid account on actual offload stock vouchers.
    db.execute(sql`
        SELECT
          COALESCE((
            SELECT SUM(ve.debit_amount::numeric)
            FROM sp_prepaid_charges p
            JOIN vouchers v ON v.id = p.voucher_id AND v.deleted_at IS NULL
            JOIN voucher_entries ve ON ve.voucher_id = v.id
            WHERE p.company_id = ${companyId} AND ve.debit_amount::numeric > 0
          ), 0) paid,
          COALESCE((
            SELECT SUM(ve.credit_amount::numeric)
            FROM voucher_entries ve
            JOIN vouchers v ON v.id = ve.voucher_id AND v.deleted_at IS NULL
            JOIN ledger_accounts la ON la.id = ve.ledger_account_id AND la.deleted_at IS NULL
            JOIN sp_offloads o ON o.voucher_id_stock = v.id AND o.company_id = v.company_id
            WHERE v.company_id = ${companyId} AND la.sub_type = 'sp_prepaid'
          ), 0) used
      `),
    // Parent-agent source register.
    db.execute(sql`
        SELECT COALESCE(SUM(oc.amount_usd::numeric), 0) charge_total
        FROM sp_offload_charges oc
        WHERE oc.company_id = ${companyId} AND oc.charge_type = 'parent_agent'
      `),
    // Matching credits to Prepaid Expenses on offload stock vouchers.
    db.execute(sql`
        SELECT COALESCE(SUM(ve.credit_amount::numeric), 0) posted_total
        FROM voucher_entries ve
        JOIN vouchers v ON v.id = ve.voucher_id AND v.deleted_at IS NULL
        JOIN ledger_accounts la ON la.id = ve.ledger_account_id AND la.deleted_at IS NULL
        JOIN sp_offloads o ON o.voucher_id_stock = ve.voucher_id AND o.company_id = v.company_id
        WHERE v.company_id = ${companyId}
          AND la.sub_type = 'sp_prepaid_expenses'
          AND EXISTS (
            SELECT 1 FROM sp_offload_charges oc
            WHERE oc.offload_id = o.id AND oc.charge_type = 'parent_agent'
          )
      `),
  ]);

  return await collectFullReconciliationChecks(
    companyId,
    stock,
    inventory,
    otw,
    otwAsset,
    otwClearing,
    payable,
    payableCounterparty,
    saleRegister,
    saleVoucherCredits,
    statements,
    statementCounterparty,
    profit,
    saleVoucherHeaders,
    splits,
    openings,
    openingVouchers,
    containers,
    offloadCosts,
    prepaid,
    prepaidPosted,
    parentAgent,
    parentAgentPosted
  );
}
