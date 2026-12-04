import {writeOrdinarySackStockTx} from "./ordinarySackStockTx";
import {lockSackPosCompanyTx} from "./retailSackPosStockTx";
import { and, eq } from "drizzle-orm";
import { retailStockMovements, retailStockOperations, retailProductVariants, retailProducts, locations, companySettings } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { toMoney } from "../../lib/money";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { companyClosedThroughTx } from "../accounting/voucherCorrection";
import { writeAuditEvent } from "../audit";
import { trackRetailStockValueTx } from "./retailInventoryJournal";
import { retireFullyOffsetTransferJournalsTx } from "./retailTransferJournalRetirement";
import { addMovement, lockInventoryRow, nextAverageCost, setInventoryQuantity } from "./retailStockLedger";
import { ensureRetailVariant } from "./retailSaleService";
import { nextRetailTransferQuantities } from "./retailStockMath";

export type RetailTransferLine = { variantId: number; quantity: number };
export type RetailTransferActor = { userId: string; username?: string | null };
type TransferRequest = {
  fromLocationId: number; toLocationId: number; items: RetailTransferLine[]; notes?: string;
};
type Operation = typeof retailStockOperations.$inferSelect;

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new HttpError(409, message);
}

const number = (value: unknown) => Number(value ?? 0);
const quantity = (value: number) => toMoney(value).toDecimalPlaces(6).toNumber();

export function normalizeRetailTransferLines(lines: RetailTransferLine[]): RetailTransferLine[] {
  check(lines.length > 0 && lines.length <= 250, "Add between 1 and 250 distinct items");
  const seen = new Set<number>();
  return lines.map(line => {
    check(Number.isSafeInteger(line.variantId) && line.variantId > 0 &&
      Number.isFinite(line.quantity) && line.quantity > 0 && line.quantity <= 100000 &&
      quantity(line.quantity) === line.quantity && !seen.has(line.variantId), "Invalid or duplicate transfer item");
    seen.add(line.variantId);
    return { variantId: line.variantId, quantity: line.quantity };
  }).sort((a, b) => a.variantId - b.variantId);
}

function canonicalRequest(input: TransferRequest) {
  return { fromLocationId: input.fromLocationId, toLocationId: input.toLocationId,
    notes: input.notes?.trim() ?? "", items: normalizeRetailTransferLines(input.items) };
}

async function readOperation(tx: DbTransaction, companyId: number, id: number, lock: boolean) {
  const query = tx.select().from(retailStockOperations)
    .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, id)));
  const [op] = await query.for(lock ? "update" : "share");
  check(op && ["transfer", "transfer_dispatch"].includes(op.operationType), "Retail stock transfer not found");
  return op;
}

function transferLocations(op: Operation) {
  const fromLocationId = number(op.metadata.fromLocationId);
  const toLocationId = number(op.metadata.toLocationId);
  check(Number.isSafeInteger(fromLocationId) && Number.isSafeInteger(toLocationId) &&
    fromLocationId > 0 && toLocationId > 0 && fromLocationId !== toLocationId, "Transfer location evidence is invalid");
  return { fromLocationId, toLocationId };
}

async function transferDate(tx: DbTransaction, op: Operation) {
  const stored = op.metadata.voucherDate;
  if (typeof stored === "string" && /^\d{4}-\d{2}-\d{2}$/.test(stored)) return stored;
  const [setting] = await tx.select({ timezone: companySettings.timezone }).from(companySettings)
    .where(eq(companySettings.companyId, op.companyId));
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: setting?.timezone || "UTC",
      year: "numeric", month: "2-digit", day: "2-digit" }).format(op.createdAt);
  } catch {
    return op.createdAt.toISOString().slice(0, 10);
  }
}

/** Current net units come from the stock movement ledger, including audited
 * corrections. Legacy single-line transfers need no fabricated voucher/backfill. */
async function loadTransferLines(tx: DbTransaction, op: Operation) {
  const { fromLocationId, toLocationId } = transferLocations(op);
  const rows = await tx.select({
    id: retailStockMovements.id, variantId: retailStockMovements.variantId,
    locationId: retailStockMovements.locationId, delta: retailStockMovements.quantityDelta,
    movementType: retailStockMovements.movementType,
    name: retailProducts.name, code: retailProducts.code, barcode: retailProductVariants.barcode,
    color: retailProductVariants.color, size: retailProductVariants.size,
    variantImages: retailProductVariants.imageUrls, productImages: retailProducts.imageUrls,
  }).from(retailStockMovements)
    .innerJoin(retailProductVariants, and(eq(retailProductVariants.id, retailStockMovements.variantId),
      eq(retailProductVariants.companyId, op.companyId)))
    .innerJoin(retailProducts, and(eq(retailProducts.id, retailProductVariants.productId), eq(retailProducts.companyId, op.companyId)))
    .where(and(eq(retailStockMovements.companyId, op.companyId),
      eq(retailStockMovements.referenceType, "retail_transfer"), eq(retailStockMovements.referenceId, String(op.id))))
    .orderBy(retailStockMovements.id);
  const byVariant = new Map<number, { row: (typeof rows)[number]; out: number; incoming: number }>();
  for (const row of rows) {
    check(["transfer_in", "transfer_out"].includes(row.movementType) &&
      [fromLocationId, toLocationId].includes(row.locationId), "Transfer movement evidence is inconsistent");
    const item = byVariant.get(row.variantId) ?? { row, out: 0, incoming: 0 };
    if (row.locationId === fromLocationId) item.out = quantity(item.out - number(row.delta));
    else item.incoming = quantity(item.incoming + number(row.delta));
    byVariant.set(row.variantId, item);
  }
  const inTransit = op.operationType === "transfer_dispatch" && op.metadata.status === "otw";
  check(rows.length > 0 && [...byVariant.values()].every(item =>
    item.out >= 0 && (inTransit ? item.incoming === 0 : item.incoming === item.out)),
    "Transfer movement evidence does not reconcile");
  return [...byVariant.values()].filter(item => item.out > 0).map(({ row, out }) => ({
    variantId: row.variantId, quantity: out, name: row.name, code: row.code,
    barcode: row.barcode, color: row.color, size: row.size,
    imageUrls: [...(row.variantImages ?? []), ...(row.productImages ?? [])],
  })).sort((a, b) => a.variantId - b.variantId);
}

async function document(tx: DbTransaction, op: Operation) {
  const { fromLocationId, toLocationId } = transferLocations(op);
  const items = await loadTransferLines(tx, op);
  const names = await tx.select({ id: locations.id, name: locations.name }).from(locations)
    .where(eq(locations.companyId, op.companyId));
  return {
    id: op.id, voucherNumber: "RETAIL-TRANSFER-" + op.id,
    voucherDate: await transferDate(tx, op), fromLocationId, toLocationId,
    fromLocationName: names.find(row => row.id === fromLocationId)?.name ?? String(fromLocationId),
    toLocationName: names.find(row => row.id === toLocationId)?.name ?? String(toLocationId),
    notes: typeof op.metadata.notes === "string" ? op.metadata.notes : "",
    status: op.metadata.status === "deleted" ? "deleted" : op.operationType === "transfer_dispatch" ? String(op.metadata.status ?? "unknown") : "received",
    revision: number(op.metadata.revision),
    canEditItems: op.operationType === "transfer" && op.metadata.status !== "deleted",
    items,
  };
}

export async function readRetailTransferDocumentTx(tx: DbTransaction, companyId: number, id: number) {
  const op = await readOperation(tx, companyId, id, false);
  if (op.metadata.status === "deleted") throw new HttpError(404, "Stock transfer has been deleted");
  return document(tx, op);
}

/** Apply only the net quantity change. For a reduction the original destination
 * gives back units at its actual carrying cost; for an increase the source
 * supplies more units at its carrying cost. No unrelated inventory is reset. */
async function moveTransferDeltas(
  tx: DbTransaction, companyId: number, opId: number, from: number, to: number,
  deltas: RetailTransferLine[], revision: number, actor: RetailTransferActor, canSellNegativeStock: boolean
) {
  await lockSackPosCompanyTx(tx,companyId);
  const changed = deltas.filter(line => line.quantity !== 0).sort((a, b) => a.variantId - b.variantId);
  for (const line of changed) if (line.quantity > 0) await ensureRetailVariant(tx, companyId, line.variantId);
  const keys = changed.flatMap(line => [from, to].sort((a, b) => a - b).map(locationId => ({
    variantId: line.variantId, locationId,
  })));
  for (const key of keys) await lockInventoryRow(tx, companyId, key.variantId, key.locationId);
  const tracker = await trackRetailStockValueTx(tx, companyId, keys);
  let sourceQuantity = 0;
  let destinationQuantity = 0;
  for (const line of changed) {
    const forward = line.quantity > 0;
    const giver = forward ? from : to;
    const receiver = forward ? to : from;
    const qty = Math.abs(line.quantity);
    const source = await lockInventoryRow(tx, companyId, line.variantId, giver);
    const destination = await lockInventoryRow(tx, companyId, line.variantId, receiver);
    let after: ReturnType<typeof nextRetailTransferQuantities>;
    try {
      after = nextRetailTransferQuantities(source.quantity, destination.quantity, qty, canSellNegativeStock);
    } catch {
      throw new HttpError(409, "Insufficient stock to correct transfer. Variant " + line.variantId + " has " + source.quantity + " available.");
    }
    if (!forward) check(source.quantity >= qty && destination.quantity >= 0,
      "The receiving stock is no longer available for a complete reversal");
    const tracked=await writeOrdinarySackStockTx(tx,{companyId,variantId:line.variantId,locationId:giver,
      actor,eventKey:"transfer:"+opId+":"+revision+":"+line.variantId,tracker,kind:"transfer",
      quantity:qty,destination:receiver,documentId:opId,revision,reverse:!forward});
    if(!tracked)await setInventoryQuantity(tx, companyId, line.variantId, giver, after.sourceAfter);
    // Zero-cost units are still real inventory. Blending them at a nonzero
    // transfer cost must not silently increase the value of existing units.
    const destinationCost = destination.quantity >= 0 && after.destinationAfter > 0
      ? toMoney(destination.quantity).times(destination.averageCost)
        .plus(toMoney(qty).times(source.averageCost)).div(after.destinationAfter).toDecimalPlaces(6).toNumber()
      : nextAverageCost(destination.quantity, destination.averageCost, qty, source.averageCost);
    if(!tracked)await setInventoryQuantity(tx, companyId, line.variantId, receiver, after.destinationAfter, destinationCost);
    const key = "retail-transfer:" + opId + ":" + revision + ":" + line.variantId;
    await addMovement(tx, {
      companyId, variantId: line.variantId, locationId: giver, movementType: "transfer_out",
      quantityDelta: -qty, before: source.quantity, after: after.sourceAfter,
      eventKey: key + ":out", referenceType: "retail_transfer", referenceId: opId,
      createdBy: actor.userId, metadata: { toLocationId: receiver, revision, sourceUnitCost: String(source.averageCost),...(tracked?{sackStock:tracked.allocation}:{}) },
    });
    await addMovement(tx, {
      companyId, variantId: line.variantId, locationId: receiver, movementType: "transfer_in",
      quantityDelta: qty, before: destination.quantity, after: after.destinationAfter,
      eventKey: key + ":in", referenceType: "retail_transfer", referenceId: opId,
      createdBy: actor.userId, metadata: { fromLocationId: giver, revision, sourceUnitCost: String(source.averageCost),...(tracked?{sackStock:tracked.allocation}:{}) },
    });
    sourceQuantity = forward ? after.sourceAfter : after.destinationAfter;
    destinationQuantity = forward ? after.destinationAfter : after.sourceAfter;
  }
  const voucherId = changed.length ? await tracker.post({
    kind: "transfer", sourceId: revision ? opId + "-revision-" + revision : opId,
    description: "Retail stock transfer #" + opId + (revision ? " correction " + revision : ""),
    actor,
  }) : null;
  return { sourceQuantity, destinationQuantity, voucherId };
}

export async function createRetailTransferDocumentTx(
  tx: DbTransaction, companyId: number, input: TransferRequest & { idempotencyKey: string },
  actor: RetailTransferActor, canSellNegativeStock: boolean
) {
  const request = canonicalRequest(input);
  check(request.fromLocationId !== request.toLocationId, "Choose different locations");
  const voucherDate = await companyBusinessDate(companyId, tx);
  const [op] = await tx.insert(retailStockOperations).values({
    companyId, operationType: "transfer", idempotencyKey: input.idempotencyKey, createdBy: actor.userId,
    metadata: { ...request, originalRequest: request, voucherDate, revision: 0, status: "received" },
  }).onConflictDoNothing({ target: [retailStockOperations.companyId, retailStockOperations.idempotencyKey] }).returning();
  if (!op) {
    const [existing] = await tx.select().from(retailStockOperations).where(and(
      eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.idempotencyKey, input.idempotencyKey)));
    check(existing?.operationType === "transfer", "Transfer operation key belongs to another transaction");
    check(existing.metadata.status !== "deleted", "This transfer was deleted; create a new transfer instead");
    const original = existing.metadata.originalRequest;
    const prior = original && typeof original === "object" ? canonicalRequest(original as TransferRequest) :
      canonicalRequest({ ...transferLocations(existing), notes: String(existing.metadata.notes ?? ""),
        items: await loadTransferLines(tx, existing) });
    check(JSON.stringify(prior) === JSON.stringify(request), "Transfer operation key belongs to a different transfer");
    return { replayed: true, operationId: existing.id };
  }
  const amounts = await moveTransferDeltas(tx, companyId, op.id, request.fromLocationId, request.toLocationId,
    request.items, 0, actor, canSellNegativeStock);
  return { replayed: false, operationId: op.id, ...amounts };
}

export async function editRetailTransferDocumentTx(
  tx: DbTransaction, companyId: number, id: number, input: { expectedRevision: number; items: RetailTransferLine[]; notes: string },
  actor: RetailTransferActor, authorize: (locations: number[]) => void
) {
  const op = await readOperation(tx, companyId, id, true);
  check(op.metadata.status !== "deleted", "Deleted stock transfers cannot be edited");
  const before = await document(tx, op);
  authorize([before.fromLocationId, before.toLocationId]);
  check(before.revision === input.expectedRevision, "Transfer changed; reopen the voucher before editing");
  const closedThrough = await companyClosedThroughTx(tx, companyId);
  check(!closedThrough || before.voucherDate > closedThrough, "Transfer belongs to a closed accounting period");
  const items = normalizeRetailTransferLines(input.items);
  const old = new Map(before.items.map(item => [item.variantId, item.quantity]));
  const next = new Map(items.map(item => [item.variantId, item.quantity]));
  const deltas = [...new Set([...old.keys(), ...next.keys()])].map(variantId => ({
    variantId, quantity: quantity((next.get(variantId) ?? 0) - (old.get(variantId) ?? 0)),
  })).filter(line => line.quantity !== 0);
  check(before.canEditItems || !deltas.length, "Dispatched transfers cannot change items after dispatch; only notes may be edited");
  const notes = input.notes.trim();
  if (!deltas.length && notes === before.notes) return before;
  const revision = before.revision + 1;
  await moveTransferDeltas(tx, companyId, id, before.fromLocationId, before.toLocationId, deltas, revision, actor, false);
  const [updated] = await tx.update(retailStockOperations)
    .set({ metadata: { ...op.metadata, originalRequest: op.metadata.originalRequest ?? canonicalRequest({ fromLocationId: before.fromLocationId, toLocationId: before.toLocationId, items: before.items, notes: before.notes }), items, notes, revision, editedAt: new Date().toISOString(), editedBy: actor.userId } })
    .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, id))).returning();
  const after = await document(tx, updated);
  await writeAuditEvent({
    companyId, userId: actor.userId, username: actor.username ?? actor.userId,
    action: "update", tableName: "retail_stock_operations", recordId: id,
    recordIdentifier: before.voucherNumber, changes: { transfer: { old: before, new: after } },
  }, tx);
  return after;
}

/** Void the original transfer, not a synthetic Daybook voucher ID.
 * Reverse the remaining net units, then retire only journals whose complete
 * accounting effect is demonstrably offset. Every write is in one transaction.
 */
export async function deleteRetailTransferDocumentTx(
  tx: DbTransaction, companyId: number, id: number, expectedRevision: number,
  actor: RetailTransferActor, authorize: (locations: number[]) => void
): Promise<{ deleted: true; replayed: boolean; operationId: number }> {
  const op = await readOperation(tx, companyId, id, true);
  const { fromLocationId, toLocationId } = transferLocations(op);
  authorize([fromLocationId, toLocationId]);
  if (op.metadata.status === "deleted") return { deleted: true, replayed: true, operationId: id };
  const before = await document(tx, op);
  check(before.revision === expectedRevision, "Transfer changed; reopen the voucher before deleting");
  check(before.status === "received", "A shipment still in transit must be resolved through its dispatch workflow");
  check(before.items.length > 0, "The original transfer items cannot be verified");
  const closedThrough = await companyClosedThroughTx(tx, companyId);
  check(!closedThrough || before.voucherDate > closedThrough, "Transfer belongs to a closed accounting period");
  const revision = before.revision + 1;
  const reversal = await moveTransferDeltas(tx, companyId, id, fromLocationId, toLocationId,
    before.items.map(item => ({ variantId: item.variantId, quantity: -item.quantity })), revision, actor, false);
  await retireFullyOffsetTransferJournalsTx(tx, {
    companyId, operationId: id, revision, reversalVoucherId: reversal.voucherId, actor,
  });
  const [updated] = await tx.update(retailStockOperations).set({
    metadata: { ...op.metadata, originalRequest: op.metadata.originalRequest ?? canonicalRequest({
      fromLocationId, toLocationId, items: before.items, notes: before.notes,
    }), status: "deleted", revision, items: [], deletedAt: new Date().toISOString(), deletedBy: actor.userId },
  }).where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, id))).returning();
  const after = await document(tx, updated);
  check(after.items.length === 0, "Transfer reversal did not return every unit");
  await writeAuditEvent({
    companyId, userId: actor.userId, username: actor.username ?? actor.userId, action: "delete",
    tableName: "retail_stock_operations", recordId: id, recordIdentifier: before.voucherNumber,
    reason: "Reverse and delete Retail stock transfer",
    changes: { transfer: { old: before, new: after } },
  }, tx);
  return { deleted: true, replayed: false, operationId: id };
}
