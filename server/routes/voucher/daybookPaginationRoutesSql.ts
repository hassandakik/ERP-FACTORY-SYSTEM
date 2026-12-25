import { revisedImportedPurchaseAmountSql } from "../../services/intercompany/importedPurchaseDaybook";
import {
  historicalPurchaseDaybookAmountSql,
  historicalOriginalPurchaseDaybookAmountSql,
} from "../../services/intercompany/historicalPurchaseDaybook";
import { gcCancelledOffloadVoucherIdsSql, gcDaybookCtes } from "./goldenCoastDaybookSql";
// Extracted from ./daybookPaginationRoutes.ts
import { groupedLinkedOffloadDaybookRows, linkedOffloadDaybookCte } from "./linkedOffloadDaybookSql";

/**
 * One daybook row per container offload, with its charges and the value of its lines.
 * offloadConditions hold literals, code-owned helper output and bind()-generated $n placeholders only.
 */
function offloadRowsCte(offloadConditions: string[]): string {
  return `offload_rows AS (
          SELECT
            'offload'::text AS row_type,
            co.offloaded_at::date AS sort_date,
            99 AS type_rank,
            co.id AS sort_id,
            jsonb_build_object(
              'id', co.id,
              'containerId', co.container_id,
              'containerNumber', c.container_number,
              'locationId', co.location_id,
              'locationName', l.name,
              'duties', co.duties,
              'officeCharges', co.office_charges,
              'transferCharges', co.transfer_charges,
              'transportFees', co.transport_fees,
              'totalCharges', co.total_charges,
              'totalBales', co.total_bales,
              'additionalCostPerBale', co.additional_cost_per_bale,
              'offloadedAt', co.offloaded_at,
              'itemsTotal', COALESCE(
                (
                  SELECT SUM(coi.total_value)
                  FROM container_offload_items coi
                  WHERE coi.offload_id = co.id
                ),
                0
              )
            ) AS payload
          FROM container_offloads co
          JOIN containers c ON c.id = co.container_id
          LEFT JOIN locations l ON l.id = co.location_id
          WHERE ${offloadConditions.join(" AND ")}
        )`;
}

/**
 * The voucher and container-offload CTEs the daybook page and chunk queries share.
 * voucherConditions and offloadConditions hold literals, code-owned helper output and
 * bind()-generated $n placeholders only; hideStockTransferAmountsParam is a bind() placeholder.
 */
export function daybookBaseCtes(
  voucherConditions: string[],
  offloadConditions: string[],
  hideStockTransferAmountsParam: string,
  retailTransferCte?: string,
  retailReceiptCte?: string,
  includeLinkedOffloads = false,
  includeHistoricalPurchases = false,
  preferOriginalHistoricalPurchase = false
): string {
  const historicalAmount = includeHistoricalPurchases
    ? preferOriginalHistoricalPurchase
      ? historicalOriginalPurchaseDaybookAmountSql
      : historicalPurchaseDaybookAmountSql
    : "v.total_amount";
  const amount = includeHistoricalPurchases
    ? `COALESCE((${revisedImportedPurchaseAmountSql}), (${historicalAmount}))`
    : historicalAmount;
  const voucherWhere = voucherConditions.map((condition) =>
    condition.startsWith("v.total_amount::numeric ") ? condition.replace("v.total_amount", `(${amount})`) : condition
  );
  return `
        ${gcDaybookCtes(voucherConditions, hideStockTransferAmountsParam)},
        gc_cancelled_offload_vouchers AS (${gcCancelledOffloadVoucherIdsSql}),
        voucher_rows AS (
          SELECT
            'voucher'::text AS row_type,
            COALESCE(v.effective_date, v.voucher_date)::date AS sort_date,
            CASE v.voucher_type
              WHEN 'Purchase' THEN 0
              WHEN 'PurchaseOrder' THEN 1
              WHEN 'Sales' THEN 2
              WHEN 'POS' THEN 3
              WHEN 'Payment' THEN 4
              WHEN 'Receipt' THEN 5
              WHEN 'Journal' THEN 6
              WHEN 'Contra' THEN 7
              WHEN 'StockTransfer' THEN 8
              WHEN 'Stock Transfer' THEN 8
              WHEN 'Credit Note' THEN 9
              WHEN 'Debit Note' THEN 10
              ELSE 98
            END AS type_rank,
            v.id AS sort_id,
            jsonb_build_object(
              'id', v.id,
              'companyId', v.company_id,
              'locationId', v.location_id,
              'locationName', v.location_name,
              'voucherNumber', v.voucher_number,
              'voucherType', v.voucher_type,
              'voucherDate', v.voucher_date,
              'effectiveDate', v.effective_date,
              'description',
                CASE
                  WHEN LOWER(REPLACE(v.voucher_type, ' ', '')) IN ('stocktransfer', 'transfer')
                  THEN COALESCE(
                    (
                      SELECT 'Stock Transfer from "' ||
                             string_agg(DISTINCT src.name, ', ' ORDER BY src.name) ||
                             '" to "' || dst.name || '"'
                      FROM stock_transfer_vouchers st
                      JOIN locations dst ON dst.id = st.destination_location_id AND dst.company_id = v.company_id
                      JOIN stock_transfer_items sti ON sti.transfer_id = st.id
                      JOIN locations src ON src.id = COALESCE(sti.source_location_id, st.source_location_id)
                        AND src.company_id = v.company_id
                      WHERE st.voucher_id = v.id
                      GROUP BY dst.name
                      LIMIT 1
                    ),
                    v.description
                  )
                  ELSE v.description
                END,
              'totalAmount',
                CASE WHEN v.source_module = 'ERP_POS_CORRECTION' THEN COALESCE((SELECT sum(si.total_sales) FROM sales_items si WHERE si.voucher_id = v.id),0)
                  WHEN ${hideStockTransferAmountsParam}::boolean
                   AND LOWER(REPLACE(v.voucher_type, ' ', '')) = 'stocktransfer'
                    THEN 0
                  WHEN v.voucher_type = 'Journal'
                   AND EXISTS (
                     SELECT 1
                     FROM voucher_entries ve_gcow
                     JOIN ledger_accounts la_gcow ON la_gcow.id = ve_gcow.ledger_account_id
                     WHERE ve_gcow.voucher_id = v.id
                       AND la_gcow.sub_type = 'gc_owner_withdrawal_clearing'
                   )
                    THEN v.total_amount::numeric / 2
                  ELSE (${amount})
                END,
              'currency', v.currency,
              'optional', v.optional,
              'shiftId', v.shift_id,
              'exchangeRate', v.exchange_rate,
              'sourceModule', v.source_module,
              'isCreditSale', v.is_credit_sale,
              'clientSaleId', v.client_sale_id,
              'createdAt', v.created_at
            ) AS payload
          FROM vouchers v
          WHERE ${voucherWhere.join(" AND ")}
            AND NOT EXISTS (SELECT 1 FROM gc_sources s WHERE s.voucher_id = v.id AND s.company_id = v.company_id)
            AND NOT EXISTS (SELECT 1 FROM gc_cancelled_offload_vouchers cv
              WHERE cv.company_id = v.company_id AND v.id IN (cv.original_voucher_id, cv.reversal_voucher_id))
        ),
        ${offloadRowsCte(offloadConditions)},
        ${retailTransferCte ? `${retailTransferCte},` : ""}
        ${retailReceiptCte ? `${retailReceiptCte},` : ""}
        ${includeLinkedOffloads ? `${linkedOffloadDaybookCte},` : ""}
        combined AS (
          SELECT * FROM voucher_rows
          UNION ALL
          SELECT * FROM offload_rows
          UNION ALL SELECT * FROM gc_rows
          ${includeLinkedOffloads ? "UNION ALL SELECT * FROM linked_offload_rows" : ""}
          ${retailTransferCte ? "UNION ALL SELECT * FROM retail_transfer_rows" : ""}
          ${retailReceiptCte ? "UNION ALL SELECT * FROM retail_receipt_rows" : ""}
        )${includeLinkedOffloads ? `, display_rows AS (${groupedLinkedOffloadDaybookRows})` : ""}`;
}
