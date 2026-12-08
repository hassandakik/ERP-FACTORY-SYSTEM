import { sql } from "drizzle-orm";
import { db } from "../../db";
import { projectCutoverOtw,type CutoverOtwRow } from "./propertiesCutoverOtwProjection";

/** Tenant-specific valuation only; no parent membership widening or statement
 * details are returned. All values come from immutable enrollment, trade,
 * original manifest, revision and receipt/cancellation identities. */
export async function readPropertiesCutoverOtw(companyId:number,asOf:string|null){
  const day=asOf??new Date().toISOString().slice(0,10);
  const result=await db.execute<CutoverOtwRow>(sql`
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
    LEFT JOIN public.intercompany_trade_cancellations c ON c.trade_id=t.id AND c.source_company_id=t.source_company_id
      AND c.destination_company_id=t.destination_company_id
    WHERE (t.source_company_id=${companyId} OR t.destination_company_id=${companyId})
      AND public.erp_company_scope_matches(${companyId})
      AND t.state IN ('active','canceled')
    ORDER BY t.id
  `);
  return projectCutoverOtw(companyId,day,result.rows);
}
