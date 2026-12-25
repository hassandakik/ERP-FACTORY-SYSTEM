import { sql } from "drizzle-orm";
import type { CompanyScopedTransaction } from "../security/transactionCompanyScope";
import { MoneyDecimal } from "../../lib/money";
import { postStockMovementTx, type StockMovementAdapter } from "../inventory/stockMovementIntegrityService";
import { compensateLinkedReceiptStockTx } from "./compensateLinkedReceiptStockTx";
import { loadLinkedReceiptCorrectionStockTx } from "./loadLinkedReceiptCorrectionStockTx";
import { postLinkedReceiptCorrectionJournalsTx } from "./postLinkedReceiptCorrectionJournalsTx";
import { planLinkedReceiptLifecycle } from "./linkedReceiptLifecycle";

type JournalWriter = Parameters<typeof postLinkedReceiptCorrectionJournalsTx>[2];
type ReceiptWriter = (input: {
  companyId: number;
  locationId: number;
  stockItemId: number;
  quantity: string;
  value: string;
}) => Promise<{
  exactReceiptImage?: {
    existedBefore: boolean;
    before: { quantity: string; totalValue: string; costMemory: string };
    after: { quantity: string; totalValue: string; costMemory: string };
  };
}>;
type Input = {
  companyId: number;
  receiptId: number;
  expectedVersion: number;
  expectedPostingDate: string;
  action: "suspend" | "correct-date";
  correctionDate: string;
  replacementDate?: string;
  actor: { userId: string; reason: string };
};
function resultRows(result: unknown): Record<string, unknown>[] {
  if (result && typeof result === "object" && "rows" in result && Array.isArray(result.rows)) return result.rows;
  throw new Error("Linked correction query did not return rows");
}

/** Moving across another movement could recost a prior sale or interfere with
the stock sequence even when today's balance happens to be unchanged. */
async function rejectMoveAcrossActivityTx(
  tx: CompanyScopedTransaction,
  companyId: number,
  stockProof: Awaited<ReturnType<typeof loadLinkedReceiptCorrectionStockTx>>,
  target: string
) {
  // Moving across another movement could recost a prior sale or interfere with
  // the stock sequence even when today's balance happens to be unchanged.
  const ids = sql.join(
    stockProof.items.map((row) => sql`${row.stockItemId}`),
    sql`, `
  );
  const other = await tx.execute(sql`
      SELECT id FROM public.canonical_stock_movements
      WHERE company_id=${companyId} AND stock_item_id IN (${ids})
        AND (occurred_at AT TIME ZONE 'UTC')::date BETWEEN
          least(${stockProof.postingDate}::date,${target}::date)
          AND greatest(${stockProof.postingDate}::date,${target}::date)
        AND NOT (source_type='intercompany-destination-receipt' AND source_id=${String(stockProof.tradeId)})
      LIMIT 1
    `);
  rejectConflictingOffload(other);
}

/** Receives the same stock again on the new date, and refuses anything that differs from the original receipt. */
async function repostReceiptStockTx(
  tx: CompanyScopedTransaction,
  {
    version,
    target,
    reversed,
    dependencies,
    input,
  }: {
    version: number;
    target: string | undefined;
    reversed: Awaited<ReturnType<typeof compensateLinkedReceiptStockTx>>;
    dependencies: { receive: ReceiptWriter; stock: StockMovementAdapter<CompanyScopedTransaction> };
    input: Input;
  }
) {
  const replacementMovementIds: number[] = [];
  if (target) {
    for (const item of reversed.items) {
      const result = await dependencies.receive({
        companyId: input.companyId,
        locationId: reversed.locationId,
        stockItemId: item.stockItemId,
        quantity: item.quantity,
        value: item.value,
      });
      const actual = result.exactReceiptImage?.after;
      if (
        !actual ||
        actual.quantity !== item.after.quantity ||
        actual.totalValue !== item.after.totalValue ||
        actual.costMemory !== item.after.costMemory
      )
        throw new Error("Reposted inventory differs from the original receipt");
      const newMovement = await postStockMovementTx(
        tx,
        {
          companyId: input.companyId,
          stockItemId: item.stockItemId,
          kind: "receipt",
          quantity: item.quantity,
          unitCost: item.unitCost,
          toLocationId: reversed.locationId,
          occurredAt: target + "T12:00:00Z",
          source: {
            sourceId: String(input.receiptId),
            sourceType: "intercompany-linked-receipt-repost",
            idempotencyKey: `ic-receipt-repost:${input.receiptId}:${version}:${item.stockItemId}`,
          },
          actor: input.actor,
          allowNegativeStock: false,
        },
        dependencies.stock
      );
      if (
        newMovement.idempotent ||
        newMovement.movements.length !== 1 ||
        !new MoneyDecimal(newMovement.value).toDecimalPlaces(2).eq(item.value)
      ) {
        throw new Error("Reposted canonical movement differs from the original");
      }
      replacementMovementIds.push(newMovement.movements[0].id);
    }
  }
  return replacementMovementIds;
}

/**
 * Draft initial-action transaction: writes inventory, journals and auditable
 * transition evidence together. It is not yet reachable from any app route.
 * The runtime scope and effective-state projections still have to be wired.
 */
export async function applyInitialLinkedReceiptCorrectionTx(
  tx: CompanyScopedTransaction,
  input: Input,
  dependencies: { stock: StockMovementAdapter; journals: JournalWriter; receive: ReceiptWriter }
) {
  const stockProof = await loadLinkedReceiptCorrectionStockTx(tx, input);
  if (stockProof.postingDate !== input.expectedPostingDate || input.expectedVersion !== 1) {
    throw new Error("Refresh the linked offload before correcting it");
  }
  const planned = planLinkedReceiptLifecycle(
    {
      companyId: input.companyId,
      receiptId: input.receiptId,
      version: 1,
      state: "active",
      postingDate: stockProof.postingDate,
    },
    {
      companyId: input.companyId,
      receiptId: input.receiptId,
      expectedVersion: input.expectedVersion,
      action: input.action,
      postingDate: input.replacementDate,
    }
  );
  const target = "postingDate" in planned ? planned.postingDate : undefined;
  if (input.action === "suspend" && (input.replacementDate || input.correctionDate < stockProof.postingDate)) {
    throw new Error("Suspension cannot be dated before the original offload");
  }

  const eventKey = `ic-linked-receipt-lifecycle:${input.receiptId}:${planned.version}`;
  const prior = await tx.execute(sql`SELECT id FROM public.intercompany_audit_events WHERE event_key=${eventKey}`);
  rejectDuplicateCorrection(prior);

  if (target) {
    await rejectMoveAcrossActivityTx(tx, input.companyId, stockProof, target);
  }
  const journals = await postLinkedReceiptCorrectionJournalsTx(
    tx,
    {
      ...input,
      replacementDate: target,
      operationVersion: planned.version,
    },
    dependencies.journals
  );
  if (journals.tradeId !== stockProof.tradeId) throw new Error("Stock and journals belong to different trades");
  const reversed = await compensateLinkedReceiptStockTx(
    tx,
    {
      ...input,
      operationVersion: planned.version,
      occurredAt: input.correctionDate + "T12:00:00Z",
    },
    dependencies.stock
  );
  const replacementMovementIds = await repostReceiptStockTx(tx, {
    version: planned.version,
    target,
    reversed,
    dependencies,
    input,
  });
  const transition = {
    state: planned.state,
    version: planned.version,
    postingDate: target ?? null,
    originalPostingDate: stockProof.postingDate,
    correctionDate: input.correctionDate,
    action: input.action,
    reason: input.actor.reason,
    receiptId: input.receiptId,
    destinationCompanyId: input.companyId,
    tradeId: journals.tradeId,
    stock: reversed.changes,
    journals: journals.changes,
    replacementMovementIds,
  };
  // Bind the new immutable audit event to the same locked database receipt,
  // not to a caller-provided relationship or container identity.
  const audit = await tx.execute(sql`
    INSERT INTO public.intercompany_audit_events
      (event_key,relationship_id,source_company_id,actor_user_id,event_type,source_reference,payload)
    SELECT ${eventKey},r.relationship_id,t.source_company_id,${input.actor.userId},
      'intercompany-linked-receipt-lifecycle',t.physical_container_id::text,${JSON.stringify(transition)}::jsonb
    FROM public.intercompany_destination_receipts r
    JOIN public.intercompany_trades t ON t.id=r.trade_id AND t.destination_company_id=r.destination_company_id
      AND t.relationship_id=r.relationship_id AND t.state='active'
    WHERE r.id=${input.receiptId} AND r.destination_company_id=${input.companyId} AND r.trade_id=${journals.tradeId}
    RETURNING id
  `);
  if (resultRows(audit).length !== 1) throw new Error("Linked receipt correction did not record its lifecycle event");
  return transition;
}

function rejectConflictingOffload(other: unknown) {
  if (resultRows(other).length) throw new Error("Cannot move this offload across other stock activity");
}

function rejectDuplicateCorrection(prior: unknown) {
  if (resultRows(prior).length) throw new Error("This linked receipt correction has already been applied");
}
