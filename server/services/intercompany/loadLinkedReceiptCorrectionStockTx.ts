import { LinkedReceiptCorrectionBlocked } from "./LinkedReceiptCorrectionBlocked";
import { MoneyDecimal } from "../../lib/money";
import { sql } from "drizzle-orm";
import { assertTransactionCompanyScope, type CompanyScopedTransaction } from "../security/transactionCompanyScope";
import { verifyLinkedReceiptCorrectionStock } from "./verifyLinkedReceiptCorrectionStock";

type Owner = {
  tradeId: number; locationId: number; postingDate: string; auditAt: string;
  evidenceVersion: string | null; evidence: unknown;
};
type EvidenceInput = Parameters<typeof verifyLinkedReceiptCorrectionStock>[0];
type EvidenceRow = EvidenceInput["rows"][number] & {
  trackedQuantity: string;
  itemCode: string | null;
  canonical: EvidenceInput["rows"][number]["canonical"] & { unitCost: string };
};

function rows<T>(result: unknown): T[] {
  if (result && typeof result === "object" && "rows" in result && Array.isArray(result.rows)) {
    return result.rows as T[];
  }
  throw new Error("Linked receipt evidence query did not return rows");
}

/**
 * Load original v1 stock facts under the authorized destination transaction.
 * A later legacy inventory write (even one that restores the same numbers)
 * invalidates the proof. This reader makes no business-data changes.
 */
export async function loadLinkedReceiptCorrectionStockTx(
  tx: CompanyScopedTransaction,
  request: { companyId: number; receiptId: number },
) {
  if (!Number.isSafeInteger(request.receiptId) || request.receiptId < 1) {
    throw new Error("A valid linked receipt is required");
  }
  const companyId = await assertTransactionCompanyScope(tx, request.companyId);
  const receiptId = request.receiptId;
  const ownerRows = rows<Owner>(await tx.execute(sql`
    SELECT r.trade_id AS "tradeId", r.location_id AS "locationId",
      r.posting_date::text AS "postingDate", a.created_at::text AS "auditAt",
      a.payload->>'stockEvidenceVersion' AS "evidenceVersion", COALESCE((SELECT revision.payload FROM public.intercompany_audit_events revision
        WHERE revision.event_type='linked-transport-edit' AND revision.source_reference=r.id::text
          AND revision.relationship_id=r.relationship_id AND revision.source_company_id=t.source_company_id
          AND revision.payload->>'destinationCompanyId'=r.destination_company_id::text
          AND revision.payload->>'tradeId'=r.trade_id::text ORDER BY revision.id DESC LIMIT 1)->'stockEvidence', (SELECT replay.payload->'stockEvidence' FROM public.intercompany_audit_events replay
        WHERE replay.event_key='ic-original-cost-replay:'||r.id::text
          AND replay.event_type='intercompany-original-cost-replay'
          AND replay.relationship_id=r.relationship_id AND replay.source_company_id=t.source_company_id
          AND replay.payload->>'destinationCompanyId'=r.destination_company_id::text
          AND replay.payload->>'tradeId'=r.trade_id::text), a.payload->'stockEvidence') AS evidence
    FROM public.intercompany_destination_receipts r
    JOIN public.intercompany_trades t ON t.id = r.trade_id
      AND t.destination_company_id = r.destination_company_id
      AND t.relationship_id = r.relationship_id AND t.state = 'active'
    JOIN public.locations l ON l.id = r.location_id
      AND l.company_id = r.destination_company_id AND l.deleted_at IS NULL
    JOIN public.intercompany_audit_events a
      ON a.event_key = 'ic-destination-stock-received:' || r.id::text
      AND a.event_type = 'intercompany-destination-stock-received'
      AND a.source_company_id = t.source_company_id AND a.relationship_id = r.relationship_id
      AND a.payload->>'tradeId' = r.trade_id::text
      AND a.payload->>'locationId' = r.location_id::text
      AND a.payload->>'destinationCompanyId' = r.destination_company_id::text
      AND a.payload->>'canonicalContainerId' = t.physical_container_id::text
      AND a.payload->>'accountingBasis' = r.accounting_basis
      AND a.payload->>'voucherId' IS NOT DISTINCT FROM r.receipt_voucher_id::text
    WHERE r.id = ${receiptId} AND r.destination_company_id = ${companyId}
    FOR UPDATE OF t, r
  `));
  const owner = ownerRows.length === 1 ? ownerRows[0] : undefined;
  if (owner?.evidenceVersion === "linked-receipt-stock-v2") {
    throw new LinkedReceiptCorrectionBlocked("LINKED_RECEIPT_SHORTAGE_SETTLEMENT",
      "This receipt settled an inventory shortage. Review the linked shortage and cost adjustment before suspending or changing its date.");
  }
  if (!owner || owner.evidenceVersion !== "linked-receipt-stock-v1") {
    throw new Error("Linked receipt has no verified original stock evidence");
  }

  // Match inventory-writer lock order first. The second query is a fresh
  // READ COMMITTED snapshot after waiting for conflicting inventory writers.
  const locks = rows<{ id: number }>(await tx.execute(sql`
    SELECT i.id FROM public.intercompany_destination_receipt_items ri
    JOIN public.inventory i ON i.stock_item_id = ri.stock_item_id
      AND i.company_id = ${companyId} AND i.location_id = ${owner.locationId}
    WHERE ri.receipt_id = ${receiptId}
    ORDER BY i.stock_item_id
    FOR UPDATE OF i
  `));
  const facts = rows<EvidenceRow>(await tx.execute(sql`
    SELECT ri.stock_item_id AS "stockItemId", ri.canonical_movement_id::text AS "receiptMovementId",
      mmax.id::text AS "latestMovementId", ri.quantity::text AS quantity, ri.value_moved::text AS value,
      COALESCE(mmax.total,0)::text AS "trackedQuantity", si.code AS "itemCode",
      (
        i.last_updated IS DISTINCT FROM (${owner.auditAt}::timestamptz)::timestamp
        OR si.id IS NULL OR NOT si.active OR si.deleted_at IS NOT NULL
        OR EXISTS (
          SELECT 1 FROM public.inventory_negative_layers n WHERE n.company_id = ${companyId}
            AND n.stock_item_id = ri.stock_item_id AND n.location_id = ${owner.locationId}
        )
        OR EXISTS (
          SELECT 1 FROM public.canonical_stock_movements later
          WHERE later.company_id = ${companyId} AND later.stock_item_id = ri.stock_item_id
            AND later.id > m.id
        )
      ) AS downstream,
      jsonb_build_object('quantity',i.quantity::text,'totalValue',i.total_value::text,
        'costMemory',i.average_rate::text) AS current,
      jsonb_build_object('id',m.id::text,'companyId',m.company_id,'locationId',m.location_id,
        'stockItemId',m.stock_item_id,'sourceId',m.source_id,'kind',m.movement_kind,'sourceType',m.source_type,
        'postingDate',(m.occurred_at AT TIME ZONE 'UTC')::date::text,
        'quantity',CASE WHEN m.quantity_delta=round(m.quantity_delta,3) THEN round(m.quantity_delta,3)::text END,
        'unitCost',m.unit_cost::text,'value',round(m.quantity_delta*m.unit_cost,2)::text) AS canonical
    FROM public.intercompany_destination_receipt_items ri
    JOIN public.inventory i ON i.stock_item_id = ri.stock_item_id
      AND i.company_id = ${companyId} AND i.location_id = ${owner.locationId}
    JOIN public.canonical_stock_movements m ON m.id = ri.canonical_movement_id
      AND m.company_id = ${companyId} AND m.location_id = ${owner.locationId} AND m.stock_item_id = ri.stock_item_id
      AND m.reversal_of_movement_id IS NULL
    JOIN LATERAL (
      SELECT c.id, SUM(c.quantity_delta) OVER () AS total FROM public.canonical_stock_movements c
      WHERE c.company_id = m.company_id AND c.location_id = m.location_id AND c.stock_item_id = m.stock_item_id
      ORDER BY c.id DESC LIMIT 1
    ) mmax ON true
    LEFT JOIN public.stock_items si ON si.id = ri.stock_item_id AND si.company_id = ${companyId}
    WHERE ri.receipt_id = ${receiptId}
    ORDER BY ri.stock_item_id
  `));
  if (locks.length !== facts.length) throw new Error("Linked receipt stock rows do not match locked inventory");
  const normalized = facts.map(fact => ({
    ...fact, receiptMovementId: Number(fact.receiptMovementId), latestMovementId: Number(fact.latestMovementId),
    canonical: { ...fact.canonical, id: Number(fact.canonical.id) },
  }));
  const items = verifyLinkedReceiptCorrectionStock({ ...owner, receiptId, companyId, rows: normalized });
  const shortages=normalized.filter(row=>new MoneyDecimal(row.trackedQuantity).lt(row.quantity));
  if (shortages.length) {
    const first=shortages[0];
    const additional=shortages.length>1?` (${shortages.length} affected items)`:"";
    throw new LinkedReceiptCorrectionBlocked("LINKED_RECEIPT_CANONICAL_BALANCE",
      `Stock ledger for ${first.itemCode||"item "+first.stockItemId} at the receiving location shows `+
      `${new MoneyDecimal(first.trackedQuantity).toFixed()} available; this receipt requires `+
      `${new MoneyDecimal(first.quantity).toFixed()}${additional}. Reconcile the stock ledger before retrying.`);
  }
  return {
    tradeId: owner.tradeId, locationId: owner.locationId, postingDate: owner.postingDate,
    items: items.map((item, index) => ({ ...item, unitCost: normalized[index].canonical.unitCost })),
  };
}
