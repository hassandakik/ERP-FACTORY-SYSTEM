import { sql } from "drizzle-orm";
import { assertTransactionCompanyScope, type CompanyScopedTransaction } from "../security/transactionCompanyScope";
import { planLinkedPeriodicSuspension } from "./planLinkedPeriodicSuspension";

type PlanInput = Parameters<typeof planLinkedPeriodicSuspension>[0];
type Header = Pick<PlanInput, "tradeId" | "locationId" | "basis" | "postingDate" | "evidenceVersion" | "evidence">;
type StockRow = Omit<PlanInput["rows"][number], "settlement"> & {
  datedOriginal: { quantity: string; valueDelta: string; date: string; id: string } | null;
};
function rows<T>(result: unknown): T[] {
  if (result && typeof result === "object" && "rows" in result && Array.isArray(result.rows)) return result.rows as T[];
  throw new Error("The receipt query did not return stock evidence");
}

/** Internal evidence reader and locks, not permission to post an inventory correction. */
export async function loadLinkedPeriodicSuspensionPlanTx(
  tx: CompanyScopedTransaction,
  input: { companyId: number; receiptId: number }
) {
  const companyId = await assertTransactionCompanyScope(tx, input.companyId);
  if (!Number.isSafeInteger(input.receiptId) || input.receiptId <= 0) throw new Error("Invalid linked receipt");
  const { receiptId } = input;
  const headers = rows<Header>(
    await tx.execute(sql`
    SELECT r.trade_id AS "tradeId", r.location_id AS "locationId", r.accounting_basis AS basis,
      r.posting_date::text AS "postingDate", a.payload->>'stockEvidenceVersion' AS "evidenceVersion",
      COALESCE((SELECT revision.payload FROM public.intercompany_audit_events revision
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
    JOIN public.intercompany_trades t ON t.id=r.trade_id AND t.relationship_id=r.relationship_id
      AND t.destination_company_id=r.destination_company_id AND t.state='active'
    JOIN public.locations l ON l.id=r.location_id AND l.company_id=r.destination_company_id AND l.deleted_at IS NULL
    JOIN public.intercompany_audit_events a ON a.event_key='ic-destination-stock-received:'||r.id::text
      AND a.event_type='intercompany-destination-stock-received' AND a.relationship_id=r.relationship_id
      AND a.source_company_id=t.source_company_id AND a.payload->>'tradeId'=t.id::text
      AND a.payload->>'canonicalContainerId'=t.physical_container_id::text
      AND a.payload->>'destinationCompanyId'=r.destination_company_id::text
      AND a.payload->>'locationId'=r.location_id::text AND a.payload->>'accountingBasis'=r.accounting_basis
    WHERE r.id=${receiptId} AND r.destination_company_id=${companyId} AND r.receipt_voucher_id IS NULL
      AND r.accounting_basis='historical-periodic'
      AND a.payload->>'voucherId' IS NULL
      AND (a.payload->>'stockEvidenceVersion'='linked-receipt-stock-v1'
        OR (a.payload->>'stockEvidenceVersion'='linked-receipt-stock-v2'
            AND a.payload#>>'{stockVarianceSettlement,accountingBasis}'='historical-periodic'
            AND a.payload#>>'{stockVarianceSettlement,voucherId}' IS NULL))
    FOR UPDATE OF t,r
  `)
  );
  const header = headers[0];
  if (headers.length !== 1 || !Array.isArray(header?.evidence)) throw new Error("No verified periodic linked receipt");
  const { locationId, tradeId } = header;
  const count = rows<{ n: number }>(
    await tx.execute(sql`
    SELECT count(*)::int n FROM public.intercompany_destination_receipt_items WHERE receipt_id=${receiptId}
  `)
  )[0]?.n;
  const stock = rows<StockRow>(
    await tx.execute(sql`
    SELECT ri.stock_item_id AS "stockItemId", m.id::int AS "movementId", ri.value_moved::text AS gross,
      ri.quantity::text AS quantity,
      jsonb_build_object('quantity',i.quantity::text,'totalValue',i.total_value::text,'costMemory',i.average_rate::text) AS current,
      jsonb_build_object('companyId',m.company_id,'locationId',m.location_id,'stockItemId',m.stock_item_id,
        'tradeId',${tradeId}::int,'id',m.id,'kind',m.movement_kind,'sourceType',m.source_type,
        'date',(m.occurred_at AT TIME ZONE 'UTC')::date::text,'quantity',m.quantity_delta::text,
        'value',round(m.quantity_delta*m.unit_cost,2)::text,'reversed',EXISTS (
          SELECT 1 FROM public.canonical_stock_movements mv WHERE mv.company_id=m.company_id AND mv.reversal_of_movement_id=m.id
        )) AS canonical,
      (SELECT jsonb_build_object('quantity',v.quantity_delta::text,'valueDelta',v.value_delta::text,
         'date',v.movement_date::text,'id',v.id::text)
         FROM public.inventory_value_movements v WHERE v.company_id=${companyId} AND v.location_id=${locationId}
           AND v.stock_item_id=ri.stock_item_id AND v.source_type='intercompany-receipt-settlement'
           AND v.source_number=${"IC-RECEIPT-SETTLEMENT-" + receiptId} AND v.source_id=${String(receiptId)}
      ) AS "datedOriginal"
    FROM public.intercompany_destination_receipt_items ri
    JOIN public.inventory i ON i.company_id=${companyId} AND i.location_id=${locationId} AND i.stock_item_id=ri.stock_item_id
    JOIN public.stock_items si ON si.company_id=${companyId} AND si.id=ri.stock_item_id AND si.active AND si.deleted_at IS NULL
    JOIN public.canonical_stock_movements m ON m.id=ri.canonical_movement_id AND m.stock_item_id=ri.stock_item_id
      AND m.company_id=${companyId} AND m.location_id=${locationId} AND m.source_id=${String(tradeId)}
      AND m.reversal_of_movement_id IS NULL AND ri.landed_value=ri.value_moved
    WHERE ri.receipt_id=${receiptId}
    ORDER BY ri.stock_item_id
    FOR UPDATE OF i
  `)
  );
  if (!count || stock.length !== count) throw new Error("Receipt and locked stock lines do not reconcile");
  const records = stock.map((row) => {
    const evidence = header.evidence.find((part) => part.stockItemId === row.stockItemId);
    if (header.evidenceVersion === "linked-receipt-stock-v2") {
      if (
        !row.datedOriginal ||
        !evidence?.settlement ||
        row.datedOriginal.quantity !== row.quantity ||
        row.datedOriginal.date !== header.postingDate
      )
        throw new Error("No matching dated receipt settlement");
      return {
        ...row,
        settlement: { valueDelta: row.datedOriginal.valueDelta, cogsVariance: evidence.settlement.cogsVariance },
      };
    }
    if (row.datedOriginal) throw new Error("Unexpected dated settlement for this receipt");
    return { ...row, settlement: null };
  });
  return { ...header, plan: planLinkedPeriodicSuspension({ ...header, companyId, receiptId, rows: records }) };
}
