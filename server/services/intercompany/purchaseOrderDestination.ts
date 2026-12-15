import { sql } from "drizzle-orm";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { logger } from "../../lib/logger";

export type PurchaseOrderDestination = { companyId: number; companyName: string | null };

/**
 * Destination company of the intercompany import a source PO belongs to.
 * Each destination keeps its own supplier proforma, so the voucher dialog's
 * Compare link must select the proforma for this destination, not the source's.
 * Only trades where the PO's company is the source are considered.
 * Prefers the trade created from this exact PO, then the container's active trade.
 */
export async function resolvePurchaseOrderDestination(
  purchaseOrderId: number,
  sourceCompanyId: number,
  containerId: number | null | undefined
): Promise<PurchaseOrderDestination | null> {
  try {
    const result = await db.execute(sql`
      SELECT t.destination_company_id AS company_id, d.name AS company_name
      FROM intercompany_trades t
      LEFT JOIN companies d ON d.id = t.destination_company_id
      WHERE t.source_company_id = ${sourceCompanyId}
        AND (t.original_supplier_po_id = ${purchaseOrderId}
         OR (${containerId ?? null}::integer IS NOT NULL AND t.physical_container_id = ${containerId ?? null}::integer))
      ORDER BY (t.original_supplier_po_id = ${purchaseOrderId}) DESC NULLS LAST,
               (t.state = 'active') DESC,
               t.id DESC
      LIMIT 1
    `);
    const row = resultRows<{ company_id: unknown; company_name: unknown }>(result)[0];
    const companyId = Number(row?.company_id);
    if (!row || !Number.isSafeInteger(companyId) || companyId <= 0) return null;
    return { companyId, companyName: row.company_name == null ? null : String(row.company_name) };
  } catch (error) {
    // Display-only enrichment: never fail the voucher view because of it.
    logger.warn("PO destination lookup skipped", { module: "view-entries", error });
    return null;
  }
}
