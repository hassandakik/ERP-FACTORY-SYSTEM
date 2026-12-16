/** All offload effects share one transaction. No supplier posting. */
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { companies, retailStockOperations } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { companyClosedThroughTx } from "../accounting/voucherCorrectionHelpers";
import { lockSackReceiptNamespaceTx } from "./retail-sack-custody/retailSackReceiptReferenceGuard";
import { type RetailJournalActor } from "./retail-sack-custody/retailLedgerPosting";
import { offloadOneTx } from "./offloadOneSackTx";
import { sackBulkOffloadSchema, sackOffloadSchema, bulkResultSchema, type Selection } from "./sackOffloadContracts";
export { sackBulkOffloadSchema, sackOffloadSchema, sackOffloadResultSchema } from "./sackOffloadContracts";
export const sackOffloadEnabled = () => process.env.RETAIL_SACK_OFFLOAD_ENABLED === "true";
export { readOffloadSource } from "./retail-sack-custody/retailSackOffloadSource";

type BulkScope = {
  tx: DbTransaction;
  companyId: number;
  actor: RetailJournalActor;
  toLocationId: number;
  idempotencyKey: string;
  fingerprint: string;
};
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
