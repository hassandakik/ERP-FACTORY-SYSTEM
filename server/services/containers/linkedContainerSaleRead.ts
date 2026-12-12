import { sql, type SQL } from "drizzle-orm";
import { containers } from "@shared/schema";

/** Correlated predicate: the sale belongs to the receiving company and the
 * immutable audit event binds it to this exact physical container and trade.
 * Never expose the destination customer's data through Properties. */
export function linkedDestinationSaleExists(companyId: number | SQL<number>) {
  return sql<boolean>`EXISTS (
    SELECT 1 FROM intercompany_trades t
    JOIN intercompany_audit_events a ON a.event_key='ic-linked-container-sold:'||t.id
      AND a.event_type='intercompany-linked-container-sold' AND a.source_company_id=t.source_company_id
      AND a.relationship_id=t.relationship_id
    JOIN container_sales s ON s.company_id=t.destination_company_id AND s.container_id=t.physical_container_id
      AND a.payload->>'saleId'=s.id::text AND a.payload->>'salesVoucherId'=s.voucher_id::text
    WHERE t.physical_container_id=${containers.id} AND t.source_company_id=${containers.companyId}
      AND t.destination_company_id=${companyId} AND t.state='active'
  )`;
}

export function linkedSaleSupplier(companyId: number) {
  return sql<number>`COALESCE((
    SELECT po.supplier_id FROM intercompany_trades t
    JOIN purchase_orders po ON po.id=t.destination_po_id AND po.company_id=t.destination_company_id
    WHERE t.physical_container_id=${containers.id} AND t.source_company_id=${containers.companyId}
      AND t.destination_company_id=${companyId} AND t.state='active' LIMIT 1
  ), ${containers.supplierId})`;
}
