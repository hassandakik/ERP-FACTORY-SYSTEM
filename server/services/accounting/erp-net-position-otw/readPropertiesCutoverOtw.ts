import { businessToday } from "../../../lib/dateUtils";
import { sql } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../../db";
import { projectCutoverOtw, type CutoverOtwRow } from "./propertiesCutoverOtwProjection";

/** Tenant-specific valuation only; no parent membership widening or statement
 * details are returned. All values come from immutable enrollment, trade,
 * original manifest, revision and receipt/cancellation identities. */
export async function readPropertiesCutoverOtw(
  companyId: number,
  asOf: string | null,
  executor: DatabaseOrTransaction = db
) {
  const day = asOf ?? businessToday();
  const result = await executor.execute<CutoverOtwRow>(sql`
    SELECT t.id AS "tradeId",t.physical_container_id AS "containerId",
      t.source_company_id AS "sourceCompanyId",t.destination_company_id AS "destinationCompanyId",
      t.state,b.origin_kind AS "originKind",b.state AS "batchState",e.effective_date::text AS "cutoverDate",
      r.posting_date::text AS "receiptDate",c.posting_date::text AS "cancelDate",
      (a.payload#>>'{manifest,container,companyId}')::integer AS "originalCompanyId",
      a.payload#>>'{manifest,container,importDate}' AS "originalImportDate",
      a.payload#>>'{manifest,confirmedLandedCost}' AS "originalCost",
      a.payload#>>'{manifest,periodicEvidence,mode}' AS "periodicMode",
      a.payload#>>'{manifest,capitalization,mode}' AS "capitalizationMode",
      COALESCE((SELECT sum(v.amount_after-v.amount_before) FROM public.intercompany_trade_revisions v
        WHERE v.trade_id=t.id AND v.state='completed' AND v.posting_date<=${day}::date),0)::text AS "revisionDelta"
    FROM public.properties_purchasing_enrollments e
    JOIN public.intercompany_trades t ON t.relationship_id=e.relationship_id
      AND t.source_company_id=e.properties_company_id AND t.destination_company_id=e.erp_company_id
    LEFT JOIN public.intercompany_import_batch_containers bc ON bc.trade_id=t.id
    LEFT JOIN public.intercompany_import_batches b ON b.id=bc.batch_id AND b.source_company_id=t.source_company_id
    LEFT JOIN public.intercompany_audit_events a ON a.event_key='properties-historical-otw:v1:'||t.physical_container_id
      AND a.event_type='properties-historical-otw-converted' AND a.source_company_id=t.source_company_id AND a.source_reference=t.id::text
    LEFT JOIN public.intercompany_destination_receipts r ON r.trade_id=t.id AND r.destination_company_id=t.destination_company_id
      AND r.posting_date<=${day}::date AND NOT EXISTS (
        SELECT 1 FROM public.intercompany_audit_events rev
        WHERE rev.event_type='intercompany-linked-receipt-reversed' AND rev.event_key='ic-linked-receipt-reversed:'||r.id
          AND (rev.payload->>'postingDate')::date<=${day}::date)
      AND COALESCE((
        SELECT h.payload->>'action'
        FROM public.intercompany_audit_events h
        WHERE h.event_type='intercompany-linked-receipt-lifecycle'
          AND h.relationship_id=r.relationship_id AND h.source_company_id=t.source_company_id
          AND h.source_reference=t.physical_container_id::text
          AND h.payload->>'receiptId'=r.id::text AND h.payload->>'tradeId'=t.id::text
          AND h.payload->>'destinationCompanyId'=r.destination_company_id::text
          AND h.payload->>'originalPostingDate'=r.posting_date::text
          AND h.event_key='ic-linked-receipt-lifecycle:'||r.id::text||':'||(h.payload->>'version')
          AND h.payload->>'mode'='hold' AND h.payload->'stockApplied'='true'::jsonb
          AND h.payload->>'action' IN ('suspend','restore')
          AND CASE WHEN pg_input_is_valid(h.payload->>'stockDay','date') THEN (h.payload->>'stockDay')::date END <= ${day}::date
        ORDER BY h.id DESC LIMIT 1
      ),'restore') <> 'suspend' 
    LEFT JOIN public.intercompany_trade_cancellations c ON c.trade_id=t.id AND c.source_company_id=t.source_company_id
      AND c.destination_company_id=t.destination_company_id
    WHERE (t.source_company_id=${companyId} OR t.destination_company_id=${companyId})
      AND public.erp_company_scope_matches(${companyId})
      AND t.state IN ('active','canceled')
    ORDER BY t.id
  `);
  return projectCutoverOtw(companyId, day, result.rows);
}
