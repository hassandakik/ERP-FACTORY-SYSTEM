import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { retailStockOperations } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { readSubmittedSack } from "./retailSackBatchModel";
import {
  loadSackPosSourcesTx,
  bookedTrackedCostTx,
} from "./retailSackPosStockTx";
import { applyPhysicalRangeChange } from "./retailSackStockChanges.mjs";
import {
  lockInventoryRowExact,
  setSackInventoryQuantity,
} from "./retailStockLedger";
import { savedSackSaleAllocationSchema } from "./retailSackPosEvidence";
import {
  postRetailJournalTx,
  retailSystemAccountIdTx,
  type RetailJournalActor,
} from "./retailLedgerPosting";
import type { RetailStockValueTracker } from "./retailInventoryJournal";
import { ensureRetailAccountingSettingsTx } from "./retailAccountingSettingsService";
import { projectSackReceipt } from "./retailSackReceiptProjection.mjs";
import {
  verifySackCustodyTx,
  activeSackInventoryAccountTx,
} from "./retailSackCustody";

const id = z.number().int().positive(),
  money = z.string().regex(/^\d{1,14}(?:\.\d{1,6})?$/);
const allocationSchema = z.object({
  ranges: savedSackSaleAllocationSchema.shape.ranges,
  legacyQuantity: z.number().int().nonnegative(),
  legacyCost: money,
  legacyBookedCost: money,
  trackedBookedCost: money,
  exactCost: money,
  eventIds: z.array(id),
});
export async function receiveSackDispatchTx(
  tx: DbTransaction,
  p: {
    companyId: number;
    documentId: number;
    variantId: number;
    from: number;
    to: number;
    quantity: number;
    allocation: unknown;
    actor: RetailJournalActor;
    tracker: RetailStockValueTracker;
  },
) {
  const a = allocationSchema.parse(p.allocation);
  const events = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, p.companyId),
        eq(retailStockOperations.operationType, "sack_custody"),
        eq(retailStockOperations.referenceId, String(p.documentId)),
      ),
    )
    .orderBy(retailStockOperations.id)
    .for("update");
  if (
    events.length !== a.eventIds.length ||
    events.some((op) => !a.eventIds.includes(op.id))
  )
    throw Error("Dispatch custody events no longer match the transfer");
  const sackIds = [...new Set(a.ranges.map((r) => r.sackId))];
  const sources = await loadSackPosSourcesTx(tx, p.companyId, { sackIds });
  const transit = await retailSystemAccountIdTx(
    tx,
    p.companyId,
    "RETAIL-IN-TRANSIT",
  );
  const destAccount = (
    await ensureRetailAccountingSettingsTx(tx, p.companyId, p.to)
  ).inventoryAssetLedgerAccountId;
  if (a.ranges.length)
    await activeSackInventoryAccountTx(tx, p.companyId, p.to, destAccount);
  let quantity = a.legacyQuantity,
    exact = new MoneyDecimal(a.legacyCost),
    booked = new MoneyDecimal(0);
  const received: number[] = [];
  for (const op of events) {
    const s = sources.find((x) => x.id === op.metadata.sackId);
    const rows = a.ranges.filter((r) => r.sackId === s?.id);
    if (
      !s ||
      !rows.length ||
      op.metadata.stage !== "dispatch" ||
      op.metadata.documentId !== p.documentId ||
      op.metadata.destinationAccountId !== transit ||
      op.metadata.fromLocationId !== p.from ||
      op.metadata.toLocationId !== p.to
    )
      throw Error("Dispatch custody identity changed");
    await verifySackCustodyTx(tx, p.companyId, s.sack);
    const savedRows = savedSackSaleAllocationSchema.shape.ranges.parse(
      op.metadata.ranges,
    );
    if (JSON.stringify(savedRows) !== JSON.stringify(rows))
      throw Error("Transfer contents do not match its dispatch event");
    const cost = await bookedTrackedCostTx(
      tx,
      p.companyId,
      p.from,
      [s],
      rows,
      false,
    );
    if (!cost.eq(String(op.metadata.bookedCost)))
      throw Error("Dispatch booked cost changed");
    const [record] = await tx
      .insert(retailStockOperations)
      .values({
        companyId: p.companyId,
        operationType: "sack_custody",
        referenceId: String(p.documentId),
        idempotencyKey: "sack-transit-receipt:" + op.id,
        createdBy: p.actor.userId,
        metadata: {},
      })
      .returning({ id: retailStockOperations.id });
    const voucherId = await postRetailJournalTx(tx, {
      companyId: p.companyId,
      locationId: p.to,
      voucherNumber: "RETAIL-SACK-CUSTODY-" + record.id,
      sourceType: "retail-sack-custody",
      sourceId: String(record.id),
      actor: p.actor,
      reason: "Receive dispatched sack pieces",
      description: "Receive sack " + s.sack.sackReference,
      lines: [
        {
          ledgerAccountId: transit,
          amount: cost.negated(),
          narration: "Clear original dispatched pieces in transit",
        },
        {
          ledgerAccountId: destAccount,
          amount: cost,
          narration: "Receive original booked sack pieces at location " + p.to,
        },
      ],
    });
    const batches = applyPhysicalRangeChange(s.sack.batches, rows, {
      kind: "receive",
      locationId: p.to,
      accountId: destAccount,
      operationId: record.id,
      dispatchId: op.id,
    });
    for (const r of rows) {
      if (r.variantId !== p.variantId || r.locationId !== p.from)
        throw Error("Dispatch piece ownership changed");
      quantity += r.quantity;
      exact = exact.plus(r.value);
    }
    const updated = { ...s.metadata, batches, version: s.sack.version + 1 };
    readSubmittedSack(s.id, updated);
    await tx
      .update(retailStockOperations)
      .set({ metadata: updated })
      .where(
        and(
          eq(retailStockOperations.companyId, p.companyId),
          eq(retailStockOperations.id, s.id),
        ),
      );
    await tx
      .update(retailStockOperations)
      .set({
        metadata: {
          stage: "receive",
          sackId: s.id,
          fromLocationId: p.from,
          toLocationId: p.to,
          sourceAccountId: transit,
          destinationAccountId: destAccount,
          bookedCost: cost.toFixed(2),
          ranges: rows,
          voucherId,
          documentId: p.documentId,
          revision: 0,
          dispatchOperationId: op.id,
        },
      })
      .where(
        and(
          eq(retailStockOperations.companyId, p.companyId),
          eq(retailStockOperations.id, record.id),
        ),
      );
    booked = booked.plus(cost);
    received.push(record.id);
  }
  if (
    quantity !== p.quantity ||
    !exact.eq(a.exactCost) ||
    !booked.eq(a.trackedBookedCost) ||
    !new MoneyDecimal(a.legacyCost).toDecimalPlaces(2).eq(a.legacyBookedCost)
  )
    throw Error("Dispatched quantity or cost does not reconcile");
  const stock = await lockInventoryRowExact(tx, p.companyId, p.variantId, p.to);
  const next = projectSackReceipt(
    stock.quantity,
    stock.averageCost,
    p.quantity,
    exact.toFixed(6),
    stock.exactValue,
  );
  await setSackInventoryQuantity(
    tx,
    p.companyId,
    p.variantId,
    p.to,
    next.quantity,
    next.averageCost,
    exact.toFixed(6),
  );
  const projected = new MoneyDecimal(next.quantity)
    .times(next.averageCost)
    .minus(new MoneyDecimal(stock.quantity).times(stock.averageCost));
  p.tracker.adjustSackReturnDelta?.(
    { variantId: p.variantId, locationId: p.to },
    new MoneyDecimal(a.legacyCost).minus(projected),
  );
  return {
    after: next.quantity,
    legacyBookedCost: a.legacyBookedCost,
    allocation: { ...a, receivedEventIds: received },
  };
}
