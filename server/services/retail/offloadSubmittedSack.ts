/** All offload effects share one transaction. No supplier posting. */
import { createHash } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { companies, ledgerAccounts, locations, retailStockOperations } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { companyClosedThroughTx } from "../accounting/voucherCorrectionHelpers";
import { lockSackReceiptNamespaceTx } from "./retailSackReceiptReferenceGuard";
import { addMovement, lockInventoryRowExact, setSackInventoryQuantity } from "./retailStockLedger";
import { ensureRetailAccountingSettingsTx } from "./retailAccountingSettingsService";
import { postRetailJournalTx, type RetailJournalActor } from "./retailLedgerPosting";
import { readSubmittedSack } from "./retailSackBatchModel";
import { assertSubmittedSackAssetTx } from "./assertSubmittedSackAssetTx";
import { assertPriorSackOffloadsTx } from "./assertPriorSackOffloadsTx";
import { planSackOffload, summarizeSackOffload } from "./retailSackOffloadPlan.mjs";
import { projectSackOffload, reconcileSackOffload } from "./retailSackOffloadProjection.mjs";

const id = z.number().int().positive().max(2147483647);
const quantity = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const version = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const line = z.strictObject({ variantId: id, quantity });
const key = z.string().trim().min(12).max(100);
const identity = { sackId: id, expectedVersion: version };
const selection = z.discriminatedUnion("mode", [
  z.strictObject({ ...identity, mode: z.literal("all") }),
  z.strictObject({ ...identity, mode: z.literal("partial"), lines: z.array(line).min(1).max(50000) }),
]);
export const sackBulkOffloadSchema = z.strictObject({
  companyId: id,
  idempotencyKey: key,
  toLocationId: id,
  sacks: z.array(selection).min(1).max(50),
});
export const sackOffloadSchema = z.strictObject({
  idempotencyKey: key,
  expectedVersion: version,
  toLocationId: id,
  lines: z.array(line).min(1).max(50000),
});
export const sackOffloadEnabled = () => process.env.RETAIL_SACK_OFFLOAD_ENABLED === "true";
type Selection = z.infer<typeof selection>;
const stateSchema = z.strictObject({
  destinationLocationId: id,
  sourceAccountId: id,
  destinationAccountId: id,
  quantity,
  exactValue: z.string().regex(/^\d{1,14}\.\d{6}$/),
  bookedValue: z.string().regex(/^\d{1,14}\.\d{2}$/),
});
const offloadEvidence = z.object({
  submittedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  receivingAccountId: id,
  pendingAccountId: id.nullable(),
  offloadState: stateSchema.optional(),
});
export function readOffloadSource(sackId: number, raw: unknown) {
  const sack = readSubmittedSack(sackId, raw);
  return { ...sack, ...offloadEvidence.parse(raw) };
}
export const sackOffloadResultSchema = z
  .object({
    operationId: id,
    sackId: id,
    sackReference: z.string(),
    fromLocationId: id,
    toLocationId: id,
    version,
    movedQuantity: quantity,
    movedValue: z.string(),
    bookedValue: z.string(),
    remainingQuantity: z.number().int().nonnegative(),
    remainingValue: z.string(),
    cumulativeQuantity: quantity,
    cumulativeValue: z.string(),
    cumulativeBookedValue: z.string(),
    voucherId: id.nullable(),
  })
  .passthrough();
const bulkResultSchema = z
  .object({
    operationId: id,
    toLocationId: id,
    movedQuantity: quantity,
    movedValue: z.string(),
    sacks: z.array(sackOffloadResultSchema),
    fingerprint: z.string(),
  })
  .passthrough();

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
type BulkScope = {
  tx: DbTransaction;
  companyId: number;
  actor: RetailJournalActor;
  toLocationId: number;
  idempotencyKey: string;
  fingerprint: string;
};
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

async function offloadOneTx(scope: OffloadScope) {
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

async function readBulkReplay({ tx, companyId, idempotencyKey, fingerprint }: BulkScope) {
  await assertTransactionCompanyScope(tx, companyId);
  await lockSackReceiptNamespaceTx(tx, companyId);
  const [company] = await tx
    .select()
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.active, true)))
    .limit(1);
  if (!company || company.companyType !== "retail" || company.baseCurrency !== "USD")
    throw Error("Active USD Retail company required");
  const [previous] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.idempotencyKey, idempotencyKey))
    )
    .limit(1);
  if (previous) {
    if (previous.operationType !== "sack_offload_bulk" || previous.metadata.fingerprint !== fingerprint)
      throw Error("Request ID already used for different offload");
    return { ...bulkResultSchema.parse(previous.metadata), replayed: true };
  }
}

async function startBulkOffload({ tx, companyId, actor, idempotencyKey }: BulkScope) {
  const date = await companyBusinessDate(companyId, tx),
    closed = await companyClosedThroughTx(tx, companyId);
  if (closed && date <= closed) throw Error("Offload date is in a closed accounting period");
  const [batch] = await tx
    .insert(retailStockOperations)
    .values({
      companyId,
      operationType: "sack_offload_bulk",
      idempotencyKey,
      referenceId: null,
      createdBy: actor.userId,
      metadata: {},
    })
    .returning({ id: retailStockOperations.id });
  if (!batch) throw Error("Bulk offload event missing");
  return { batch, date };
}

async function applyBulkOffload(scope: BulkScope, sacks: Selection[], batch: { id: number }, date: string) {
  const { tx, companyId, toLocationId, fingerprint, actor } = scope;
  const results = [];
  let totalQuantity = 0,
    totalValue = new MoneyDecimal(0),
    totalRows = 0;
  for (const sack of sacks) {
    const result = await offloadOneTx({
      tx,
      companyId,
      input: sack,
      sackId: sack.sackId,
      toLocationId,
      bulkId: batch.id,
      date,
      actor,
    });
    totalQuantity += result.movedQuantity;
    totalValue = totalValue.plus(result.movedValue);
    totalRows += Array.isArray(result.transfers) ? result.transfers.length : 0;
    if (!Number.isSafeInteger(totalQuantity) || totalRows > 50000)
      throw Error("Bulk offload exceeds supported size; split into smaller groups");
    results.push(result);
  }
  const metadata = {
    operationId: batch.id,
    fingerprint,
    toLocationId,
    movedQuantity: totalQuantity,
    movedValue: totalValue.toFixed(6),
    offloadDate: date,
    sacks: results,
  };
  await tx
    .update(retailStockOperations)
    .set({ metadata })
    .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, batch.id)));
  return { ...bulkResultSchema.parse(metadata), replayed: false };
}

/** Atomic all-or-nothing bulk offload, including single-sack moves. */
export async function offloadSubmittedSacks(companyId: number, raw: unknown, actor: RetailJournalActor) {
  const input = sackBulkOffloadSchema.parse(raw);
  if (input.companyId !== companyId) throw Error("Active company changed; reopen sack offload");
  const sacks = [...input.sacks]
    .sort((a, b) => a.sackId - b.sackId)
    .map((s) => (s.mode === "partial" ? { ...s, lines: [...s.lines].sort((a, b) => a.variantId - b.variantId) } : s));
  if (new Set(sacks.map((s) => s.sackId)).size !== sacks.length) throw Error("Duplicate sack selection");
  if (sacks.reduce((n, s) => n + (s.mode === "partial" ? s.lines.length : 0), 0) > 50000)
    throw Error("Too many partial item rows; split the bulk offload");
  const fingerprint = createHash("sha256")
    .update(JSON.stringify({ companyId, toLocationId: input.toLocationId, sacks }))
    .digest("hex");
  const idempotencyKey = `sack-offload-bulk:${input.idempotencyKey}`;
  return db.transaction(async (tx) => {
    const scope = { tx, companyId, actor, idempotencyKey, fingerprint, toLocationId: input.toLocationId };
    const previous = await readBulkReplay(scope);
    if (previous) return previous;
    const { batch, date } = await startBulkOffload(scope);
    return applyBulkOffload(scope, sacks, batch, date);
  });
}

/** Compatibility adapter for callers of the original internal service. */
export async function offloadSubmittedSack(companyId: number, sackId: number, raw: unknown, actor: RetailJournalActor) {
  const input = sackOffloadSchema.parse(raw);
  const result = await offloadSubmittedSacks(
    companyId,
    {
      companyId,
      idempotencyKey: input.idempotencyKey,
      toLocationId: input.toLocationId,
      sacks: [{ sackId, expectedVersion: input.expectedVersion, mode: "partial", lines: input.lines }],
    },
    actor
  );
  return { ...result.sacks[0], bulkOperationId: result.operationId, replayed: result.replayed };
}
