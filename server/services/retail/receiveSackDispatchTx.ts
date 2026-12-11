import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { retailStockOperations } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { readSubmittedSack } from "./retail-sack-custody/retailSackBatchModel";
import { loadSackPosSourcesTx, bookedTrackedCostTx } from "./retailSackPosStockTx";
import { applyPhysicalRangeChange } from "./shared/retailSackStockChanges.mjs";
import { lockInventoryRowExact, setSackInventoryQuantity } from "./retailStockLedger";
import { savedSackSaleAllocationSchema } from "./retail-sack-custody/retailSackPosEvidence";
import { postRetailJournalTx, retailSystemAccountIdTx, type RetailJournalActor } from "./retail-sack-custody/retailLedgerPosting";
import type { RetailStockValueTracker } from "./retailInventoryJournal";
import { ensureRetailAccountingSettingsTx } from "./retail-accounting-settings/retailAccountingSettingsService";
import { projectSackReceipt } from "./retail-sack-custody/retailSackReceiptProjection.mjs";
import { verifySackCustodyTx, activeSackInventoryAccountTx } from "./retail-sack-custody/retailSackCustody";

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
type DispatchReceipt = {
  companyId: number;
  documentId: number;
  variantId: number;
  from: number;
  to: number;
  quantity: number;
  allocation: unknown;
  actor: RetailJournalActor;
  tracker: RetailStockValueTracker;
};

type Allocation = z.infer<typeof allocationSchema>;
type DispatchScope = { tx: DbTransaction; p: DispatchReceipt; a: Allocation; transit: number; destAccount: number };
type Event = typeof retailStockOperations.$inferSelect;
type Sources = Awaited<ReturnType<typeof loadSackPosSourcesTx>>;
type ReceivedCosts = Awaited<ReturnType<typeof dispatchCost>>;
type Posting = Awaited<ReturnType<typeof postReceiptJournal>>;
async function readDispatchEvents(tx: DbTransaction, p: DispatchReceipt, a: Allocation) {
  const events = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, p.companyId),
        eq(retailStockOperations.operationType, "sack_custody"),
        eq(retailStockOperations.referenceId, String(p.documentId))
      )
    )
    .orderBy(retailStockOperations.id)
    .for("update");
  if (events.length !== a.eventIds.length || events.some((op) => !a.eventIds.includes(op.id)))
    throw Error("Dispatch custody events no longer match the transfer");
  return events;
}

async function dispatchCost({ tx, p, a, transit }: DispatchScope, op: Event, sources: Sources) {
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
  const savedRows = savedSackSaleAllocationSchema.shape.ranges.parse(op.metadata.ranges);
  if (JSON.stringify(savedRows) !== JSON.stringify(rows))
    throw Error("Transfer contents do not match its dispatch event");
  const cost = await bookedTrackedCostTx(
    tx,
    { companyId: p.companyId, locationId: p.from, verifyLocation: false },
    [s],
    rows
  );
  if (!cost.eq(String(op.metadata.bookedCost))) throw Error("Dispatch booked cost changed");
  return { s, rows, cost };
}

async function postReceiptJournal(
  { tx, p, transit, destAccount }: DispatchScope,
  op: Event,
  { s, cost }: ReceivedCosts
) {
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
  return { record, voucherId };
}

async function applyDispatchReceipt(
  { tx, p, transit, destAccount }: DispatchScope,
  op: Event,
  { s, cost, rows }: ReceivedCosts,
  { record, voucherId }: Posting
) {
  const batches = applyPhysicalRangeChange(s.sack.batches, rows, {
    kind: "receive",
    locationId: p.to,
    accountId: destAccount,
    operationId: record.id,
    dispatchId: op.id,
  });
  let quantity = 0,
    exact = new MoneyDecimal(0);
  for (const r of rows) {
    if (r.variantId !== p.variantId || r.locationId !== p.from) throw Error("Dispatch piece ownership changed");
    quantity += r.quantity;
    exact = exact.plus(r.value);
  }
  const updated = { ...s.metadata, batches, version: s.sack.version + 1 };
  readSubmittedSack(s.id, updated);
  await tx
    .update(retailStockOperations)
    .set({ metadata: updated })
    .where(and(eq(retailStockOperations.companyId, p.companyId), eq(retailStockOperations.id, s.id)));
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
    .where(and(eq(retailStockOperations.companyId, p.companyId), eq(retailStockOperations.id, record.id)));
  return { quantity, exact };
}

async function writeDispatchStock(
  { tx, p, a }: DispatchScope,
  quantity: number,
  exact: InstanceType<typeof MoneyDecimal>,
  booked: InstanceType<typeof MoneyDecimal>,
  received: number[]
) {
  if (
    quantity !== p.quantity ||
    !exact.eq(a.exactCost) ||
    !booked.eq(a.trackedBookedCost) ||
    !new MoneyDecimal(a.legacyCost).toDecimalPlaces(2).eq(a.legacyBookedCost)
  )
    throw Error("Dispatched quantity or cost does not reconcile");
  const stock = await lockInventoryRowExact(tx, p.companyId, p.variantId, p.to);
  const next = projectSackReceipt(stock.quantity, stock.averageCost, p.quantity, exact.toFixed(6), stock.exactValue);
  await setSackInventoryQuantity(
    tx,
    { companyId: p.companyId, variantId: p.variantId, locationId: p.to },
    next.quantity,
    next.averageCost,
    exact.toFixed(6)
  );
  const projected = new MoneyDecimal(next.quantity)
    .times(next.averageCost)
    .minus(new MoneyDecimal(stock.quantity).times(stock.averageCost));
  p.tracker.adjustSackReturnDelta?.(
    { variantId: p.variantId, locationId: p.to },
    new MoneyDecimal(a.legacyCost).minus(projected)
  );
  return {
    after: next.quantity,
    legacyBookedCost: a.legacyBookedCost,
    allocation: { ...a, receivedEventIds: received },
  };
}

export async function receiveSackDispatchTx(tx: DbTransaction, p: DispatchReceipt) {
  const a = allocationSchema.parse(p.allocation);
  const events = await readDispatchEvents(tx, p, a);
  const sackIds = [...new Set(a.ranges.map((r) => r.sackId))];
  const sources = await loadSackPosSourcesTx(tx, p.companyId, { sackIds });
  const transit = await retailSystemAccountIdTx(tx, p.companyId, "RETAIL-IN-TRANSIT");
  const destAccount = (await ensureRetailAccountingSettingsTx(tx, p.companyId, p.to)).inventoryAssetLedgerAccountId;
  if (a.ranges.length) await activeSackInventoryAccountTx(tx, p.companyId, p.to, destAccount);
  let quantity = a.legacyQuantity,
    exact = new MoneyDecimal(a.legacyCost),
    booked = new MoneyDecimal(0);
  const received: number[] = [];

  const scope = { tx, p, a, transit, destAccount };
  for (const op of events) {
    const costs = await dispatchCost(scope, op, sources);
    const posting = await postReceiptJournal(scope, op, costs);
    const amounts = await applyDispatchReceipt(scope, op, costs, posting);
    quantity += amounts.quantity;
    exact = exact.plus(amounts.exact);
    booked = booked.plus(costs.cost);
    received.push(posting.record.id);
  }
  return writeDispatchStock(scope, quantity, exact, booked, received);
}
