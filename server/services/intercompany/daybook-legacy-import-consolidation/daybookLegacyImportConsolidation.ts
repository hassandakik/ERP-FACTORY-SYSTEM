import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { logger } from "../../../lib/logger";
import {
  isCompanyVoucherItem,
  projectLegacyImportVouchers,
  type LegacyImportVoucherSet,
} from "./legacyImportVoucherProjection";

const positiveId = (value: unknown): number | null => {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/** Show each legacy container import in the source daybook as one Purchase voucher. */
export async function withLegacyImportConsolidation(items: unknown[], companyId: number): Promise<unknown[]> {
  const ids = [...new Set(items.filter((item) => isCompanyVoucherItem(item, companyId)).map((item) => item.data.id))];
  if (!ids.length) return items;
  const idList = sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `
  );
  let result;
  try {
    result = await db.execute(sql`
    SELECT a.payload, t.id AS trade_id, c.container_number, s.code AS supplier_code, d.name AS destination_name,
      (SELECT n.payload->>'voucherId' FROM intercompany_audit_events n
        WHERE n.event_key = 'ic-technical-profit-normalized:' || t.id LIMIT 1) AS netting_voucher_id
    FROM intercompany_audit_events a
    JOIN intercompany_trades t ON t.id::text = split_part(a.event_key, ':', 3)
    JOIN containers c ON c.id = t.physical_container_id
    LEFT JOIN suppliers s ON s.id = c.supplier_id AND s.company_id = c.company_id
    LEFT JOIN companies d ON d.id = t.destination_company_id
    WHERE a.event_type = 'container-import-confirmed'
      AND a.event_key LIKE 'ic-container-import:%'
      AND t.source_company_id = ${companyId}
      AND t.state = 'active'
      AND a.payload ? 'sourceSaleVoucherId'
        AND NOT EXISTS (SELECT 1 FROM intercompany_audit_events x
                         WHERE x.event_key = 'ic-container-import-consolidated:' || t.id)
      AND ((a.payload->>'sourceSaleVoucherId')::integer IN (${idList})
        OR (a.payload->>'sourceCostVoucherId')::integer IN (${idList})
        OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(a.payload->'originalSupplierVoucherIds') v
                   WHERE v::integer IN (${idList})))
  `);
  } catch (error) {
    // Display-only: never fail the daybook because the projection lookup failed.
    logger.warn("Legacy import consolidation skipped", { module: "daybook", error });
    return items;
  }
  const rows = resultRows<Record<string, unknown>>(result);
  const sets: LegacyImportVoucherSet[] = rows.map((row) => {
    const payload = (row.payload ?? {}) as Record<string, unknown>;
    const purchaseVoucherIds = (
      Array.isArray(payload.originalSupplierVoucherIds) ? payload.originalSupplierVoucherIds : []
    )
      .map(positiveId)
      .filter((id): id is number => id !== null);
    const hiddenVoucherIds = [payload.sourceSaleVoucherId, payload.sourceCostVoucherId, row.netting_voucher_id]
      .map(positiveId)
      .filter((id): id is number => id !== null);
    return {
      purchaseVoucherIds,
      hiddenVoucherIds,
      containerNumber: String(row.container_number ?? ""),
      supplierCode: String(row.supplier_code ?? ""),
      destinationName: String(row.destination_name ?? ""),
    };
  });
  return projectLegacyImportVouchers(items, companyId, sets);
}
