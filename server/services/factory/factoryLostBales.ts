import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import { auditLog, factoryBales, locations } from "@shared/schema";
import { factoryTransferRef } from "@shared/factoryRefStockTransfer";
import {
  type FactoryBaleStockActionInput,
  type FactoryBaleStockActionResult,
  type FactoryLostBaleConfirm,
  type FactoryLostBaleInput,
  type FactoryLostBaleRow,
  type FactoryLostBatchReceipt,
} from "@shared/factoryLostBales";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { lockPriorityScanQueueTx } from "../../routes/factory/bales/baleStatusWriteGuards";
import { sanitizeAuditChanges, writeAuditEvent } from "../audit/auditService";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { committedFactoryBaleIds } from "./factoryBaleCommitments";
import { postFactoryRefTransfer } from "./factoryRefStockTransfer";

type Actor = { userId: string; username: string };
const LOST_BATCH = "factory_bale_loss_batch";
const STOCK_ACTION = "factory_bale_stock_action";
const lossRow = z.object({
  reference: z.string(), baleId: z.number(), articleCode: z.string().nullish(),
  productName: z.string().nullish(), weightKg: z.string(), locationId: z.number(),
  locationName: z.string(), status: z.literal("LOST"),
});
const lossReceipt = z.object({
  voucherNumber: z.string(), createdAt: z.string(), createdBy: z.string(),
  notes: z.string(), items: z.array(lossRow),
});
const actionReceipt = z.object({
  reference: z.string(), status: z.literal("IN_STOCK"),
  locationId: z.number(), transferNumber: z.string().optional(),
});

async function previousReceipt(tx: DbTransaction, companyId: number, tableName: string, requestId: string) {
  const [row] = await tx.select({ changes: auditLog.changes }).from(auditLog).where(and(
    eq(auditLog.companyId, companyId), eq(auditLog.tableName, tableName),
    eq(auditLog.recordIdentifier, requestId),
  )).limit(1);
  return row?.changes as { input?: { new?: unknown }; receipt?: { new?: unknown }; items?: { new?: unknown } } | undefined;
}

function assertReplayInput(previous: unknown, actual: unknown) {
  if (!isDeepStrictEqual(previous, actual)) {
    throw new HttpError(409, "This request ID belongs to a different stock operation.");
  }
}

export async function previewLostFactoryBales(
  tx: DbTransaction, companyId: number, input: FactoryLostBaleInput, lock = false,
): Promise<FactoryLostBaleRow[]> {
  await assertTransactionCompanyScope(tx, companyId);
  const availableLocations = await tx.select({ id: locations.id, name: locations.name }).from(locations)
    .where(and(eq(locations.companyId, companyId), eq(locations.active, true), isNull(locations.deletedAt)));
  const locationNames = new Map(availableLocations.map(row => [row.id, row.name]));
  if (input.sourceLocationId !== undefined && !locationNames.has(input.sourceLocationId)) {
    throw new HttpError(400, "Select a valid factory location.");
  }
  const refs = [...new Set(input.references.map(factoryTransferRef))];
  const query = tx.select({
    id: factoryBales.id, referenceNumber: factoryBales.referenceNumber, articleCode: factoryBales.articleCode,
    productName: factoryBales.productName, weightKg: factoryBales.weightKg, status: factoryBales.status,
    locationId: factoryBales.erpLocationId, deletedAt: factoryBales.deletedAt, quantity: factoryBales.quantity,
  }).from(factoryBales).where(and(eq(factoryBales.companyId, companyId),
    inArray(sql<string>`upper(trim(${factoryBales.referenceNumber}))`, refs))).orderBy(asc(factoryBales.id));
  const bales = lock ? await query.for("update") : await query;
  const committed = await committedFactoryBaleIds(tx, companyId, bales.map(row => row.id));
  const byRef = new Map<string, typeof bales>();
  for (const bale of bales) {
    const ref = factoryTransferRef(bale.referenceNumber);
    byRef.set(ref, [...(byRef.get(ref) ?? []), bale]);
  }
  const seen = new Set<string>();
  return input.references.map(raw => {
    const reference = factoryTransferRef(raw);
    if (seen.has(reference)) return { reference, error: "Duplicate REF code" };
    seen.add(reference);
    const matches = byRef.get(reference) ?? [];
    if (matches.length !== 1) return { reference, error: matches.length ? "Ambiguous REF code" : "Factory bale not found" };
    const bale = matches[0];
    const row: FactoryLostBaleRow = {
      reference: bale.referenceNumber, baleId: bale.id, articleCode: bale.articleCode, productName: bale.productName,
      weightKg: bale.weightKg, status: bale.status, locationId: bale.locationId,
      locationName: bale.locationId === null ? null : locationNames.get(bale.locationId) ?? null,
    };
    if (bale.deletedAt || bale.status !== "IN_STOCK") return { ...row, error: "Unavailable: " + bale.status };
    if (bale.locationId === null || !locationNames.has(bale.locationId)) return { ...row, error: "Last known location is not active" };
    if (input.sourceLocationId !== undefined && bale.locationId !== input.sourceLocationId) return { ...row, error: "Wrong source location" };
    if (committed.has(bale.id)) return { ...row, error: "Bale is committed to a loading, dispatch or container plan" };
    if (bale.quantity !== 1) return { ...row, error: "Not an individually tracked one-unit bale" };
    return row;
  });
}

export async function markFactoryBalesLostTx(
  tx: DbTransaction, companyId: number, input: FactoryLostBaleConfirm, actor: Actor,
): Promise<FactoryLostBatchReceipt> {
  await assertTransactionCompanyScope(tx, companyId);
  await lockPriorityScanQueueTx(tx, companyId);
  const voucherNumber = "LOST-" + input.requestId;
  const notes = input.notes || "Missing physical bale — retained in book inventory";
  const replayInput = { sourceLocationId: input.sourceLocationId ?? null, notes };
  const existing = await previousReceipt(tx, companyId, LOST_BATCH, voucherNumber);
  if (existing) {
    assertReplayInput(existing.input?.new, replayInput);
    const receipt = lossReceipt.parse({ ...(existing.receipt?.new as object), items: existing.items?.new });
    assertReplayInput(receipt.items.map(row => factoryTransferRef(row.reference)), input.references.map(factoryTransferRef));
    return receipt;
  }
  const rows = await previewLostFactoryBales(tx, companyId, input, true);
  const refused = rows.find(row => row.error || !row.baleId);
  if (refused) throw new HttpError(409, refused.reference + ": " + (refused.error || "Invalid bale") + ". Nothing changed.");
  const items = rows.map(row => lossRow.parse({ ...row, status: "LOST" }));
  const now = new Date();
  const changed = await tx.update(factoryBales).set({ status: "LOST", updatedAt: now })
    .where(and(eq(factoryBales.companyId, companyId), eq(factoryBales.status, "IN_STOCK"),
      isNull(factoryBales.deletedAt), inArray(factoryBales.id, items.map(row => row.baleId))))
    .returning({ id: factoryBales.id });
  if (changed.length !== items.length) throw new HttpError(409, "Bale status changed. Nothing was marked lost.");

  // A missing bale is still owned: preserve its last known location, ERP book
  // mirror quantity, weight, cost basis and all ledger accounts. Physical
  // availability queries must count IN_STOCK only. The audit links are permanent.
  await tx.insert(auditLog).values(items.map(row => ({
    companyId, userId: actor.userId, username: actor.username, action: "update",
    tableName: "factory_bales", recordId: row.baleId, recordIdentifier: row.reference,
    changes: sanitizeAuditChanges({
      status: { old: "IN_STOCK", new: "LOST" },
      locationId: { old: row.locationId, new: row.locationId },
      lossBatch: { new: voucherNumber },
    }), reason: notes,
  })));
  const header = { voucherNumber, createdAt: now.toISOString(), createdBy: actor.username, notes };
  await writeAuditEvent({
    ...actor, companyId, action: "create", tableName: LOST_BATCH, recordIdentifier: voucherNumber,
    changes: { input: { new: replayInput }, receipt: { new: header }, items: { new: items } }, reason: notes,
  }, tx);
  return { ...header, items };
}

/** Restore a lost bale and optionally transfer its existing mirror quantity in
 * the SAME transaction, or move an ordinary in-stock bale from lookup. */
export async function applyFactoryBaleStockActionTx(
  tx: DbTransaction, companyId: number, input: FactoryBaleStockActionInput, actor: Actor,
): Promise<FactoryBaleStockActionResult> {
  await assertTransactionCompanyScope(tx, companyId);
  await lockPriorityScanQueueTx(tx, companyId);
  const actionId = "BSA-" + input.requestId;
  const notes = input.notes ?? "";
  const fingerprint = { baleId: input.baleId, reference: factoryTransferRef(input.reference),
    expectedStatus: input.expectedStatus, sourceLocationId: input.sourceLocationId,
    destinationLocationId: input.destinationLocationId, notes };
  const existing = await previousReceipt(tx, companyId, STOCK_ACTION, actionId);
  if (existing) {
    assertReplayInput(existing.input?.new, fingerprint);
    return actionReceipt.parse(existing.receipt?.new);
  }
  const [bale] = await tx.select().from(factoryBales).where(and(
    eq(factoryBales.companyId, companyId), eq(factoryBales.id, input.baleId),
  )).for("update");
  if (!bale || bale.deletedAt || bale.status !== input.expectedStatus ||
      factoryTransferRef(bale.referenceNumber) !== factoryTransferRef(input.reference) ||
      bale.erpLocationId !== input.sourceLocationId || bale.quantity !== 1) {
    throw new HttpError(409, "This bale changed or is unavailable. Look it up again.");
  }
  if ((await committedFactoryBaleIds(tx, companyId, [bale.id])).has(bale.id)) {
    throw new HttpError(409, "Release the bale's loading, dispatch or plan commitment first.");
  }
  const owned = await tx.select({ id: locations.id }).from(locations).where(and(
    eq(locations.companyId, companyId), eq(locations.active, true), isNull(locations.deletedAt),
    inArray(locations.id, [...new Set([input.sourceLocationId, input.destinationLocationId])]),
  )).orderBy(asc(locations.id)).for("share");
  if (owned.length !== new Set([input.sourceLocationId, input.destinationLocationId]).size) {
    throw new HttpError(400, "Both locations must be active in this factory.");
  }
  const recover = bale.status === "LOST";
  const move = input.sourceLocationId !== input.destinationLocationId;
  if (!recover && !move) throw new HttpError(400, "Choose a different destination.");
  const reason = notes || (recover ? "Lost bale physically recovered" : "Moved from Barcode Lookup");
  if (recover) {
    const updated = await tx.update(factoryBales).set({ status: "IN_STOCK", updatedAt: new Date() }).where(and(
      eq(factoryBales.companyId, companyId), eq(factoryBales.id, bale.id), eq(factoryBales.status, "LOST"),
      isNull(factoryBales.deletedAt),
    )).returning({ id: factoryBales.id });
    if (!updated.length) throw new HttpError(409, "Bale changed concurrently.");
  }
  const transfer = move ? await postFactoryRefTransfer(tx, companyId, {
    expectedCompanyId: companyId, sourceLocationId: input.sourceLocationId,
    destinationLocationId: input.destinationLocationId, references: [bale.referenceNumber],
    notes: reason, requestId: input.requestId,
  }, actor) : undefined;
  const [current] = await tx.select({ locationId: factoryBales.erpLocationId, status: factoryBales.status })
    .from(factoryBales).where(and(eq(factoryBales.companyId, companyId), eq(factoryBales.id, bale.id)));
  if (current?.locationId !== input.destinationLocationId || current.status !== "IN_STOCK") {
    throw new HttpError(409, "The transfer did not update the bale location. Nothing changed.");
  }
  const result: FactoryBaleStockActionResult = { reference: bale.referenceNumber,
    status: "IN_STOCK", locationId: input.destinationLocationId, transferNumber: transfer?.voucherNumber };
  await writeAuditEvent({
    ...actor, companyId, action: recover ? "restore" : "transfer", tableName: "factory_bales",
    recordId: bale.id, recordIdentifier: bale.referenceNumber, reason,
    changes: { status: { old: bale.status, new: "IN_STOCK" },
      erpLocationId: { old: input.sourceLocationId, new: input.destinationLocationId },
      ...(transfer ? { transferVoucher: { new: transfer.voucherNumber } } : {}) },
  }, tx);
  await writeAuditEvent({
    ...actor, companyId, action: "create", tableName: STOCK_ACTION, recordIdentifier: actionId,
    changes: { input: { new: fingerprint }, receipt: { new: result } }, reason,
  }, tx);
  return result;
}
