import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { auditLog, factoryBales, locations } from "@shared/schema";
import { factoryTransferRef } from "@shared/factoryRefStockTransfer";
import {
  type FactoryLostBaleConfirm,
  type FactoryLostBaleInput,
  type FactoryLostBaleRow,
  type FactoryLostBatchReceipt,
} from "@shared/factoryLostBales";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { lockPriorityScanQueueTx } from "./bales/baleStatusWriteGuards";
import { sanitizeAuditChanges, writeAuditEvent } from "../audit/auditService";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { committedFactoryBaleIds } from "./shared/factoryBaleCommitments";
import { transitionFactoryBalesTx } from "./factoryStockState";
import {
  type Actor,
  LOST_BATCH,
  assertReplayInput,
  lossReceipt,
  lossRow,
  previousReceipt,
} from "./factoryBaleActionReceipts";

export async function previewLostFactoryBales(
  tx: DbTransaction,
  companyId: number,
  input: FactoryLostBaleInput,
  lock = false
): Promise<FactoryLostBaleRow[]> {
  await assertTransactionCompanyScope(tx, companyId);
  const availableLocations = await tx
    .select({ id: locations.id, name: locations.name })
    .from(locations)
    .where(and(eq(locations.companyId, companyId), eq(locations.active, true), isNull(locations.deletedAt)));
  const locationNames = new Map(availableLocations.map((row) => [row.id, row.name]));
  if (input.sourceLocationId !== undefined && !locationNames.has(input.sourceLocationId)) {
    throw new HttpError(400, "Select a valid factory location.");
  }
  const refs = [...new Set(input.references.map(factoryTransferRef))];
  const query = tx
    .select({
      id: factoryBales.id,
      referenceNumber: factoryBales.referenceNumber,
      articleCode: factoryBales.articleCode,
      productName: factoryBales.productName,
      weightKg: factoryBales.weightKg,
      status: factoryBales.status,
      locationId: factoryBales.erpLocationId,
      deletedAt: factoryBales.deletedAt,
      quantity: factoryBales.quantity,
    })
    .from(factoryBales)
    .where(
      and(
        eq(factoryBales.companyId, companyId),
        inArray(sql<string>`upper(trim(${factoryBales.referenceNumber}))`, refs)
      )
    )
    .orderBy(asc(factoryBales.id));
  const bales = lock ? await query.for("update") : await query;
  const committed = await committedFactoryBaleIds(
    tx,
    companyId,
    bales.map((row) => row.id)
  );
  const byRef = new Map<string, typeof bales>();
  for (const bale of bales) {
    const ref = factoryTransferRef(bale.referenceNumber);
    byRef.set(ref, [...(byRef.get(ref) ?? []), bale]);
  }
  const seen = new Set<string>();
  return input.references.map((raw) => {
    const reference = factoryTransferRef(raw);
    if (seen.has(reference)) return { reference, error: "Duplicate REF code" };
    seen.add(reference);
    const matches = byRef.get(reference) ?? [];
    if (matches.length !== 1)
      return { reference, error: matches.length ? "Ambiguous REF code" : "Factory bale not found" };
    const bale = matches[0];
    const row: FactoryLostBaleRow = {
      reference: bale.referenceNumber,
      baleId: bale.id,
      articleCode: bale.articleCode,
      productName: bale.productName,
      weightKg: bale.weightKg,
      status: bale.status,
      locationId: bale.locationId,
      locationName: bale.locationId === null ? null : (locationNames.get(bale.locationId) ?? null),
    };
    if (bale.deletedAt || bale.status !== "IN_STOCK") return { ...row, error: "Unavailable: " + bale.status };
    if (bale.locationId === null || !locationNames.has(bale.locationId))
      return { ...row, error: "Last known location is not active" };
    if (input.sourceLocationId !== undefined && bale.locationId !== input.sourceLocationId)
      return { ...row, error: "Wrong source location" };
    if (committed.has(bale.id)) return { ...row, error: "Bale is committed to a loading, dispatch or container plan" };
    if (bale.quantity !== 1) return { ...row, error: "Not an individually tracked one-unit bale" };
    return row;
  });
}

export async function markFactoryBalesLostTx(
  tx: DbTransaction,
  companyId: number,
  input: FactoryLostBaleConfirm,
  actor: Actor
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
    assertReplayInput(
      receipt.items.map((row) => factoryTransferRef(row.reference)),
      input.references.map(factoryTransferRef)
    );
    return receipt;
  }
  const rows = await previewLostFactoryBales(tx, companyId, input, true);
  const refused = rows.find((row) => row.error || !row.baleId);
  if (refused)
    throw new HttpError(409, refused.reference + ": " + (refused.error || "Invalid bale") + ". Nothing changed.");
  const items = rows.map((row) => lossRow.parse({ ...row, status: "LOST" }));
  const now = new Date();
  const changed = await transitionFactoryBalesTx(tx, {
    companyId,
    baleIds: items.map((row) => row.baleId),
    fromStatuses: ["IN_STOCK"],
    toStatus: "LOST",
    activeOnly: true,
  });
  if (changed.length !== items.length) throw new HttpError(409, "Bale status changed. Nothing was marked lost.");

  // A missing bale is still owned: preserve its last known location, ERP book
  // mirror quantity, weight, cost basis and all ledger accounts. Physical
  // availability queries must count IN_STOCK only. The audit links are permanent.
  await tx.insert(auditLog).values(
    items.map((row) => ({
      companyId,
      userId: actor.userId,
      username: actor.username,
      action: "update",
      tableName: "factory_bales",
      recordId: row.baleId,
      recordIdentifier: row.reference,
      changes: sanitizeAuditChanges({
        status: { old: "IN_STOCK", new: "LOST" },
        locationId: { old: row.locationId, new: row.locationId },
        lossBatch: { new: voucherNumber },
      }),
      reason: notes,
    }))
  );
  const header = { voucherNumber, createdAt: now.toISOString(), createdBy: actor.username, notes };
  await writeAuditEvent(
    {
      ...actor,
      companyId,
      action: "create",
      tableName: LOST_BATCH,
      recordIdentifier: voucherNumber,
      changes: { input: { new: replayInput }, receipt: { new: header }, items: { new: items } },
      reason: notes,
    },
    tx
  );
  return { ...header, items };
}
