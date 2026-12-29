import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";
import { linkedReceiptStockEvidence } from "../intercompany/linkedReceiptStockEvidence";
import { receiptShortageEffect } from "./inventoryReconciliationMath";

export type ReceiptRow = {
  receipt_id: string;
  trade_id: number;
  location_id: number;
  item_id: number;
  location: string;
  code: string;
  name: string;
  reference: string;
  movement_id: string;
  quantity: string;
  gross: string;
  evidence: unknown;
};

export function verifiedReceiptShortageEffect(company: number, row: ReceiptRow): string | null {
  const evidence = row.evidence as ReturnType<typeof linkedReceiptStockEvidence> | undefined;
  if (
    !evidence?.settlement ||
    evidence.companyId !== company ||
    evidence.receiptId !== Number(row.receipt_id) ||
    evidence.locationId !== row.location_id ||
    evidence.stockItemId !== row.item_id ||
    evidence.movementId !== Number(row.movement_id) ||
    evidence.receivedQuantity !== row.quantity ||
    evidence.settlement.grossValue !== row.gross
  )
    return null;
  try {
    const verified = linkedReceiptStockEvidence({ ...evidence, image: evidence });
    if (verified.digest !== evidence.digest) return null;
    return receiptShortageEffect(verified.before, verified.after, row.gross);
  } catch {
    return null;
  }
}

export async function readInventoryReconciliationReceipts(tx: DatabaseOrTransaction, company: number, day: string) {
  const result = await tx.execute(sql`
    SELECT r.id::text AS receipt_id, t.id AS trade_id, l.id AS location_id, l.name AS location,
      s.id AS item_id, s.code, s.name, e.source_reference AS reference, i.canonical_movement_id::text AS movement_id,
      i.quantity::text, i.landed_value::text AS gross, detail.body AS evidence
    FROM intercompany_destination_receipts r
    JOIN intercompany_trades t ON t.id = r.trade_id AND t.relationship_id = r.relationship_id
      AND t.destination_company_id = r.destination_company_id AND t.state = 'active'
    JOIN intercompany_audit_events e ON e.event_key = 'ic-destination-stock-received:' || r.id::text
      AND e.event_type = 'intercompany-destination-stock-received' AND e.source_company_id = t.source_company_id
      AND e.relationship_id = r.relationship_id
      AND e.payload->>'stockEvidenceVersion' = 'linked-receipt-stock-v2'
      AND e.payload->>'canonicalContainerId' = t.physical_container_id::text
      AND e.payload->>'tradeId' = t.id::text AND e.payload->>'destinationCompanyId' = r.destination_company_id::text
      AND e.payload->>'locationId' = r.location_id::text
    JOIN locations l ON l.id = r.location_id AND l.company_id = ${company} AND l.deleted_at IS NULL
    JOIN intercompany_destination_receipt_items i ON i.receipt_id = r.id
    JOIN stock_items s ON s.id = i.stock_item_id AND s.company_id = ${company}
    LEFT JOIN LATERAL (SELECT (SELECT revision.payload FROM public.intercompany_audit_events revision
        WHERE revision.event_type='linked-transport-edit' AND revision.source_reference=r.id::text
          AND revision.relationship_id=r.relationship_id AND revision.source_company_id=t.source_company_id
          AND revision.payload->>'destinationCompanyId'=r.destination_company_id::text
          AND revision.payload->>'tradeId'=r.trade_id::text ORDER BY revision.id DESC LIMIT 1) AS body) latest ON true
    JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(coalesce(latest.body,e.payload)->'stockEvidence') = 'array'
      THEN coalesce(latest.body,e.payload)->'stockEvidence' ELSE '[]'::jsonb END) detail(body)
      ON detail.body->>'stockItemId' = i.stock_item_id::text
    WHERE r.destination_company_id = ${company} AND r.posting_date = ${day}::date
      AND NOT EXISTS (SELECT 1 FROM public.ic_receipt_amendment_effective amendment WHERE amendment.receipt_id=r.id)
    ORDER BY r.id, s.id LIMIT 2001
  `);
  return result.rows as ReceiptRow[];
}
