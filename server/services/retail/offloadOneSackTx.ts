import { and, eq, inArray, isNull } from "drizzle-orm";
import { ledgerAccounts, locations, retailStockOperations } from "@shared/schema";
import { type DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { addMovement, lockInventoryRowExact, setSackInventoryQuantity } from "./retailStockLedger";
import { ensureRetailAccountingSettingsTx } from "./retail-accounting-settings/retailAccountingSettingsService";
import { postRetailJournalTx, type RetailJournalActor } from "./retail-sack-custody/retailLedgerPosting";
import { readOffloadSource } from "./retail-sack-custody/retailSackOffloadSource";
import { assertSubmittedSackAssetTx } from "./retail-sack-custody/assertSubmittedSackAssetTx";
import { assertPriorSackOffloadsTx } from "./retail-sack-custody/assertPriorSackOffloadsTx";
import { planSackOffload, summarizeSackOffload } from "./retail-sack-custody/retailSackOffloadPlan.mjs";
import { projectSackOffload, reconcileSackOffload } from "./retail-sack-custody/retailSackOffloadProjection.mjs";
import { sackOffloadResultSchema, type Selection } from "./sackOffloadContracts";

type OffloadScope = {
  tx: DbTransaction;
  companyId: number;
  input: Selection;
  toLocationId: number;
  bulkId: number;
  date: string;
  actor: RetailJournalActor;
  sackId: number;
};
type OffloadSack = ReturnType<typeof readOffloadSource>;
type OffloadPlan = ReturnType<typeof planSackOffload>;
type Operation = typeof retailStockOperations.$inferSelect;
type OffloadEvent = OffloadScope & { sack: OffloadSack; event: { id: number }; plan: OffloadPlan };
type Accounts = { sourceAccountId: number; destinationAccountId: number };
async function lockSubmission({ tx, companyId, sackId, input, date }: OffloadScope) {
  const [record] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.id, sackId),
        eq(retailStockOperations.operationType, "pending_sack")
      )
    )
    .limit(1)
    .for("update");
  if (!record) throw Error("Submitted sack not found");
  const sack = readOffloadSource(sackId, record.metadata);
  if (sack.version !== input.expectedVersion) throw Error("Sack changed; reload before offloading");
  if (date < sack.submittedDate) throw Error("Offload cannot precede sack submission");
  return { record, sack };
}

async function lockOffloadLocations({ tx, companyId, toLocationId }: OffloadScope, sack: OffloadSack) {
  const owned = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(
      and(
        eq(locations.companyId, companyId),
        eq(locations.active, true),
        isNull(locations.deletedAt),
        inArray(locations.id, [sack.locationId, toLocationId])
      )
    )
    .orderBy(locations.id)
    .for("update");
  if (owned.length !== 2) throw Error("Both locations must be active in this company");
}

async function readOffloadAccounts(
  { tx, companyId, toLocationId, sackId }: OffloadScope,
  sack: OffloadSack,
  record: Operation
) {
  const sourceAccounts = await ensureRetailAccountingSettingsTx(tx, companyId, sack.locationId);
  const destAccounts = await ensureRetailAccountingSettingsTx(tx, companyId, toLocationId);
  const sourceAccountId = sourceAccounts.inventoryAssetLedgerAccountId,
    destinationAccountId = destAccounts.inventoryAssetLedgerAccountId;
  await assertSubmittedSackAssetTx(tx, companyId, sackId, record.metadata, sourceAccountId);
  const [destinationAsset] = await tx
    .select({ id: ledgerAccounts.id, code: ledgerAccounts.code })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.id, destinationAccountId),
        eq(ledgerAccounts.accountType, "Asset"),
        eq(ledgerAccounts.active, true),
        isNull(ledgerAccounts.deletedAt)
      )
    )
    .limit(1);
  if (
    !destinationAsset ||
    destinationAsset.code === "RETAIL-PENDING-SACK" ||
    destinationAccountId === sack.pendingAccountId
  )
    throw Error("Destination inventory must be an active non-pending asset");
  if (
    sack.offloadState &&
    (sack.offloadState.sourceAccountId !== sourceAccountId ||
      sack.offloadState.destinationAccountId !== destinationAccountId)
  )
    throw Error("Offload account mapping changed; reconcile prior transfers first");
  return { sourceAccountId, destinationAccountId };
}

async function createOffloadEvent({ tx, companyId, bulkId, sackId, actor }: OffloadScope) {
  const [event] = await tx
    .insert(retailStockOperations)
    .values({
      companyId,
      operationType: "sack_offload",
      idempotencyKey: `sack-offload-child:${bulkId}:${sackId}`,
      referenceId: String(sackId),
      createdBy: actor.userId,
      metadata: {},
    })
    .returning({ id: retailStockOperations.id });
  if (!event) throw Error("Offload event was not created");
  return event;
}

async function movePlannedStock({
  tx,
  companyId,
  toLocationId,
  sackId,
  bulkId,
  actor,
  sack,
  event,
  plan,
}: OffloadEvent) {
  const projections: ReturnType<typeof projectSackOffload>[] = [];
  for (const transfer of plan.transfers) {
    const { variantId, quantity, value } = transfer;
    const firstId = Math.min(sack.locationId, toLocationId),
      secondId = Math.max(sack.locationId, toLocationId);
    const first = await lockInventoryRowExact(tx, companyId, variantId, firstId);
    const second = await lockInventoryRowExact(tx, companyId, variantId, secondId);
    const source = firstId === sack.locationId ? first : second,
      destination = firstId === sack.locationId ? second : first;
    const p = projectSackOffload(source, destination, quantity, value);
    projections.push(p);
    await setSackInventoryQuantity(
      tx,
      { companyId, variantId, locationId: sack.locationId },
      p.source.quantity,
      p.source.averageCost,
      "-" + value
    );
    await setSackInventoryQuantity(
      tx,
      { companyId, variantId, locationId: toLocationId },
      p.destination.quantity,
      p.destination.averageCost,
      value
    );
    for (const m of [
      {
        locationId: sack.locationId,
        movementType: "transfer_out",
        before: source.quantity,
        after: p.source.quantity,
        quantityDelta: -quantity,
      },
      {
        locationId: toLocationId,
        movementType: "transfer_in",
        before: destination.quantity,
        after: p.destination.quantity,
        quantityDelta: quantity,
      },
    ]) {
      await addMovement(tx, {
        companyId,
        variantId,
        ...m,
        eventKey: `sack-offload:${event.id}:${variantId}:${m.movementType}`,
        referenceType: "sack_offload",
        referenceId: event.id,
        createdBy: actor.userId,
        metadata: { sackId, sackReference: sack.sackReference, bulkId, baseValue: value },
      });
    }
  }
  const reconciliation = reconcileSackOffload(projections, plan.movedValue);
  return reconciliation;
}

async function postTransferJournal(
  { tx, companyId, toLocationId, date, actor, sack, event, plan }: OffloadEvent,
  { sourceAccountId, destinationAccountId }: Accounts
) {
  // Cumulative cents preserve the originally booked asset even if the sack
  // is moved in many fractional-cent batches. Shared GL account means no JV.
  const booked = new MoneyDecimal(plan.bookedValue);
  let voucherId: number | null = null;
  if (sourceAccountId !== destinationAccountId && !booked.isZero()) {
    voucherId = await postRetailJournalTx(tx, {
      companyId,
      locationId: toLocationId,
      voucherNumber: `RETAIL-SACK-OFF-${event.id}`,
      sourceType: "retail-sack-offload",
      sourceId: String(event.id),
      description: `Offload sack ${sack.sackReference}`,
      voucherDate: date,
      actor,
      reason: "Internal sack transfer",
      lines: [
        { ledgerAccountId: sourceAccountId, amount: booked.negated(), narration: "Receiving stock out" },
        { ledgerAccountId: destinationAccountId, amount: booked, narration: "Main stock in" },
      ],
    });
    if (!voucherId) throw Error("Offload transfer journal missing");
  }
  return voucherId;
}

async function recordOffload(
  { tx, companyId, sackId, toLocationId, date, actor, sack, event, input, bulkId, plan }: OffloadEvent,
  record: Operation,
  { sourceAccountId, destinationAccountId }: Accounts,
  voucherId: number | null,
  reconciliation: ReturnType<typeof reconcileSackOffload>
) {
  const offloadState = {
    destinationLocationId: toLocationId,
    sourceAccountId,
    destinationAccountId,
    quantity: plan.cumulativeQuantity,
    exactValue: plan.cumulativeValue,
    bookedValue: plan.cumulativeBookedValue,
  };
  const updated = {
    ...record.metadata,
    batches: plan.batches,
    version: sack.version + 1,
    offloadState,
    lastOffloadAt: new Date().toISOString(),
    lastOffloadBy: actor.userId,
  };
  summarizeSackOffload(sackId, readOffloadSource(sackId, updated));
  const metadata = {
    operationId: event.id,
    bulkId,
    sackId,
    sackReference: sack.sackReference,
    fromLocationId: sack.locationId,
    toLocationId,
    version: sack.version + 1,
    mode: input.mode,
    transfers: plan.transfers,
    movedRanges: plan.moved,
    movedQuantity: plan.movedQuantity,
    movedValue: plan.movedValue,
    bookedValue: plan.bookedValue,
    remainingQuantity: plan.remainingQuantity,
    remainingValue: plan.remainingValue,
    cumulativeQuantity: plan.cumulativeQuantity,
    cumulativeValue: plan.cumulativeValue,
    cumulativeBookedValue: plan.cumulativeBookedValue,
    sourceAccountId,
    destinationAccountId,
    voucherId,
    reconciliation,
    offloadDate: date,
  };
  await tx
    .update(retailStockOperations)
    .set({ metadata: updated })
    .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, sackId)));
  await tx
    .update(retailStockOperations)
    .set({ metadata })
    .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, event.id)));
  return sackOffloadResultSchema.parse(metadata);
}

export async function offloadOneTx(scope: OffloadScope) {
  const { tx, companyId, sackId, toLocationId, input } = scope;
  const { record, sack } = await lockSubmission(scope);
  const plan = planSackOffload(sackId, sack, toLocationId, input);
  await lockOffloadLocations(scope, sack);
  const accounts = await readOffloadAccounts(scope, sack, record);
  await assertPriorSackOffloadsTx(tx, companyId, sackId, sack);
  const event = await createOffloadEvent(scope);
  const offload = { ...scope, sack, event, plan };
  const reconciliation = await movePlannedStock(offload);
  const voucherId = await postTransferJournal(offload, accounts);
  return recordOffload(offload, record, accounts, voucherId, reconciliation);
}
