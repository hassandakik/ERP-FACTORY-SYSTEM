import { sql } from "drizzle-orm";
import { assertTransactionCompanyScope, type CompanyScopedTransaction } from "../security/transactionCompanyScope";
import { linkedReceiptStockEvidence } from "./linkedReceiptStockEvidence";

type Image = ReturnType<typeof linkedReceiptStockEvidence>;
type Suspension = {
  tradeId: number;
  locationId: number;
  originalPostingDate: string;
  correctionDate: string;
  suspendedAt: string;
  sourceCompanyId: number;
  relationshipId: number;
  containerId: number;
  originalStock: Image[];
  stock: { itemId: number; originalMovementId: number; reversalMovementId: number; quantity: string; value: string }[];
  journals: { originalVoucherId: number; compensationVoucherId: number; replacementVoucherId: null }[];
};

const records = <T>(value: unknown): T[] => {
  if (value && typeof value === "object" && "rows" in value && Array.isArray(value.rows)) return value.rows as T[];
  throw new Error("Linked suspension evidence query did not return rows");
};

async function loadSuspendedReceiptTx(tx: CompanyScopedTransaction, companyId: number, receiptId: number) {
  const found = records<Suspension>(
    await tx.execute(sql`
    SELECT t.id AS "tradeId", t.source_company_id AS "sourceCompanyId", t.relationship_id AS "relationshipId",
      t.physical_container_id AS "containerId", r.location_id AS "locationId",
      r.posting_date::text AS "originalPostingDate", s.created_at::text AS "suspendedAt",
      s.payload->>'correctionDate' AS "correctionDate", a.payload->'stockEvidence' AS "originalStock",
      s.payload->'stock' AS stock, s.payload->'journals' AS journals
    FROM public.intercompany_destination_receipts r
    JOIN public.intercompany_trades t ON t.id=r.trade_id AND t.destination_company_id=r.destination_company_id
      AND t.relationship_id=r.relationship_id AND t.state='active'
    JOIN public.locations l ON l.id=r.location_id AND l.company_id=${companyId} AND l.deleted_at IS NULL
    JOIN public.intercompany_audit_events s ON s.event_key='ic-linked-receipt-lifecycle:'||r.id::text||':2'
      AND s.event_type='intercompany-linked-receipt-lifecycle' AND s.source_company_id=t.source_company_id
      AND s.relationship_id=t.relationship_id AND s.source_reference=t.physical_container_id::text
      AND s.payload->>'receiptId'=r.id::text AND s.payload->>'tradeId'=t.id::text
      AND s.payload->>'destinationCompanyId'=r.destination_company_id::text
      AND s.payload->>'version'='2' AND s.payload->>'state'='suspended' AND s.payload->>'action'='suspend'
      AND s.payload->>'originalPostingDate'=r.posting_date::text AND s.payload->>'postingDate' IS NULL
      AND s.payload->>'correctionDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      AND pg_input_is_valid(s.payload->>'correctionDate','date')
    JOIN public.intercompany_audit_events a ON a.event_key='ic-destination-stock-received:'||r.id::text
      AND a.event_type='intercompany-destination-stock-received'
      AND a.relationship_id=r.relationship_id AND a.source_company_id=t.source_company_id
      AND a.payload->>'tradeId'=t.id::text AND a.payload->>'locationId'=r.location_id::text
      AND a.payload->>'destinationCompanyId'=r.destination_company_id::text
      AND a.payload->>'stockEvidenceVersion'='linked-receipt-stock-v1'
    WHERE r.id=${receiptId} AND r.destination_company_id=${companyId}
    FOR UPDATE OF t,r
  `)
  );
  const state = found[0];
  if (
    found.length !== 1 ||
    !Array.isArray(state.originalStock) ||
    !Array.isArray(state.stock) ||
    !state.stock.length ||
    state.stock.length !== state.originalStock.length ||
    !Array.isArray(state.journals)
  ) {
    throw new Error("No verified suspended linked receipt was found");
  }
  return state;
}

async function loadSuspendedMovementsTx(
  tx: CompanyScopedTransaction,
  state: Suspension,
  companyId: number,
  receiptId: number
) {
  const movements = records<{
    originalId: number;
    itemId: number;
    quantity: string;
    value: string;
    unitCost: string;
    reversalId: number;
    stockChanged: boolean;
    present: boolean;
    currentQuantity: string | null;
    currentValue: string | null;
    currentCost: string | null;
  }>(
    await tx.execute(sql`
    SELECT m.id::text AS "originalId", ri.stock_item_id AS "itemId",
      ri.quantity::text AS quantity, ri.value_moved::text AS value, m.unit_cost::text AS "unitCost",
      rev.id::text AS "reversalId", (i.id IS NOT NULL) AS present,
      i.quantity::text AS "currentQuantity",i.total_value::text AS "currentValue",i.average_rate::text AS "currentCost",
      ((i.id IS NOT NULL AND i.last_updated IS DISTINCT FROM (${state.suspendedAt}::timestamptz)::timestamp)
        OR EXISTS (
          SELECT 1 FROM public.canonical_stock_movements newer
          WHERE newer.company_id=${companyId} AND newer.stock_item_id=ri.stock_item_id AND newer.id>rev.id
        ) OR EXISTS (
          SELECT 1 FROM public.inventory_negative_layers n WHERE n.company_id=${companyId}
            AND n.location_id=${state.locationId} AND n.stock_item_id=ri.stock_item_id
        )
      ) AS "stockChanged"
    FROM public.intercompany_destination_receipt_items ri
    JOIN public.stock_items si ON si.id=ri.stock_item_id AND si.company_id=${companyId}
      AND si.active AND si.deleted_at IS NULL
    JOIN public.canonical_stock_movements m ON m.id=ri.canonical_movement_id AND m.company_id=${companyId}
      AND m.stock_item_id=ri.stock_item_id AND m.location_id=${state.locationId}
      AND m.source_type='intercompany-destination-receipt' AND m.source_id=${String(state.tradeId)}
      AND m.movement_kind='receipt' AND m.reversal_of_movement_id IS NULL
      AND m.quantity_delta=ri.quantity AND round(m.quantity_delta*m.unit_cost,2)=ri.value_moved
      AND (m.occurred_at AT TIME ZONE 'UTC')::date=${state.originalPostingDate}::date
    JOIN public.canonical_stock_movements rev ON rev.reversal_of_movement_id=m.id AND rev.company_id=m.company_id
      AND rev.location_id=m.location_id AND rev.stock_item_id=m.stock_item_id
      AND rev.movement_kind='reversal' AND rev.source_type='intercompany-linked-receipt-compensation'
      AND rev.source_id=${String(receiptId)} AND rev.quantity_delta=-m.quantity_delta AND rev.unit_cost=m.unit_cost
      AND (rev.occurred_at AT TIME ZONE 'UTC')::date=${state.correctionDate}::date
    LEFT JOIN public.inventory i ON i.company_id=${companyId} AND i.location_id=${state.locationId} AND i.stock_item_id=ri.stock_item_id
    WHERE ri.receipt_id=${receiptId}
    ORDER BY ri.stock_item_id
    FOR UPDATE OF si,m,rev
  `)
  );
  if (movements.length !== state.stock.length) throw new Error("Incomplete suspended receipt stock movement chain");
  return movements;
}

export async function loadLinkedReceiptSuspensionTx(
  tx: CompanyScopedTransaction,
  input: { companyId: number; receiptId: number }
) {
  if (!Number.isSafeInteger(input.receiptId) || input.receiptId < 1) throw new Error("Invalid receipt");
  const companyId = await assertTransactionCompanyScope(tx, input.companyId);
  const receiptId = input.receiptId;
  const state = await loadSuspendedReceiptTx(tx, companyId, receiptId);
  const committed = records(
    await tx.execute(sql`
    SELECT id FROM public.intercompany_audit_events WHERE event_key=${`ic-linked-receipt-lifecycle:${receiptId}:3`}
  `)
  );
  if (committed.length) throw new Error("This linked receipt has already been restored");

  await tx.execute(sql`
    SELECT i.id FROM public.inventory i
    JOIN public.intercompany_destination_receipt_items ri ON ri.stock_item_id=i.stock_item_id AND ri.receipt_id=${receiptId}
    WHERE i.company_id=${companyId} AND i.location_id=${state.locationId}
    ORDER BY i.stock_item_id FOR UPDATE OF i
  `);
  const movements = await loadSuspendedMovementsTx(tx, state, companyId, receiptId);

  const checked = new Set<number>();
  const items = movements.map((m) => {
    const id = Number(m.originalId),
      reversalId = Number(m.reversalId);
    const proof = state.originalStock.find((row) => row.stockItemId === m.itemId);
    const journal = state.stock.find((row) => row.itemId === m.itemId);

    const invalidMovement = () =>
      checked.has(m.itemId) ||
      m.stockChanged !== false ||
      !Number.isSafeInteger(id) ||
      !Number.isSafeInteger(reversalId) ||
      reversalId <= id;
    if (
      !proof ||
      !journal ||
      invalidMovement() ||
      journal.originalMovementId !== id ||
      journal.reversalMovementId !== reversalId ||
      journal.quantity !== m.quantity ||
      journal.value !== m.value ||
      proof.existedBefore !== m.present ||
      (m.present &&
        (m.currentQuantity !== proof.before.quantity ||
          m.currentValue !== proof.before.totalValue ||
          m.currentCost !== proof.before.costMemory))
    )
      throw new Error("Stock changed while the linked receipt was suspended");
    checked.add(m.itemId);
    const rebuilt = linkedReceiptStockEvidence({
      companyId,
      receiptId,
      locationId: state.locationId,
      stockItemId: m.itemId,
      movementId: id,
      receivedQuantity: m.quantity,
      receivedValue: m.value,
      image: { existedBefore: proof.existedBefore, before: proof.before, after: proof.after },
    });
    if (rebuilt.digest !== proof.digest) throw new Error("Suspension stock image is not the original verified receipt");
    return { ...rebuilt, unitCost: m.unitCost, reversalMovementId: reversalId };
  });
  return { ...state, items };
}
