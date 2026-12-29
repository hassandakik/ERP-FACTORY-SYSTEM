/**
 * Phase 2 receipt intake drafts. A draft is not a supplier purchase and must
 * not contribute to inventory, payable or net position. Confirmed pending
 * receipts are a separate state handled by the posting workflow.
 */
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { accountingPostingRequests, companies, retailStockOperations } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { lockSackReceiptNamespaceTx } from "./retail-sack-custody/retailSackReceiptReferenceGuard";
import {
  sackIntakeDraftSchema,
  type DraftScope,
  type DraftInput,
  type Receipt,
  factoryDraftReceipt,
  externalDraftReceipt,
  verifyDraftParties,
  verifyDraftReference,
} from "./sackDraftValidation";
import { sha256Hex } from "../../lib/sha256";
export { sackIntakeDraftSchema } from "./sackDraftValidation";

export const SACK_INTAKE_DRAFT = "sack_intake_draft";
const kind = SACK_INTAKE_DRAFT;
export const discardSackIntakeSchema = z.strictObject({ expectedVersion: z.number().int().nonnegative() });
export const sackIntakeListSchema = z.strictObject({
  status: z.enum(["pending", "draft", "awaiting_receipt", "submitted", "reversed"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
});
const fingerprintOf = (input: unknown) => sha256Hex(JSON.stringify(input));
async function readDraftReplay({ tx, companyId }: DraftScope, input: DraftInput, fingerprint: string) {
  await assertTransactionCompanyScope(tx, companyId);
  await lockSackReceiptNamespaceTx(tx, companyId);
  const [company] = await tx
    .select({ id: companies.id })
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.companyType, "retail"), eq(companies.active, true)))
    .limit(1);
  if (!company) throw new Error("Active Retail company required");
  const [previous] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.idempotencyKey, input.idempotencyKey)
      )
    )
    .limit(1);
  if (previous) {
    if (![kind, "pending_sack"].includes(previous.operationType) || previous.metadata.fingerprint !== fingerprint) {
      throw new Error("Request already used for different sack details");
    }
    return { ...previous.metadata, operationId: previous.id, replayed: true };
  }
}

async function recordDraft(
  { tx, companyId }: DraftScope,
  input: DraftInput,
  receipt: Receipt,
  reference: string,
  { userId, fingerprint }: { userId: string; fingerprint: string }
) {
  const metadata = {
    ...receipt,
    sourceType: input.sourceType,
    fingerprint,
    status: "draft",
    version: 0,
    contents: [],
    voucherId: null,
    accountingStatus: "not_posted",
  };
  const [saved] = await tx
    .insert(retailStockOperations)
    .values({
      companyId,
      operationType: kind,
      idempotencyKey: input.idempotencyKey,
      referenceId: reference,
      createdBy: userId,
      metadata,
    })
    .returning({ id: retailStockOperations.id });
  if (!saved) throw new Error("Sack draft not saved");
  return { ...metadata, operationId: saved.id, replayed: false };
}

type InvoiceBatchMetadata = {
  invoiceBatchId: string;
  invoiceBatchFingerprint: string;
  invoiceBatchIndex: number;
  invoiceBatchSize: number;
  invoiceBatchTotalCents: number;
};

export async function saveSackIntakeDraftTx(
  tx: DbTransaction,
  companyId: number,
  userId: string,
  input: DraftInput,
  invoiceBatch?: InvoiceBatchMetadata
) {
  const fingerprint = fingerprintOf(input);
  const scope = { tx, companyId };
  const previous = await readDraftReplay(scope, input, fingerprint);
  if (previous) return previous;
  if (invoiceBatch && input.sourceType !== "external") throw Error("Only external invoices support batch intake");
  const receipt: Receipt =
    input.sourceType === "factory" ? await factoryDraftReceipt(scope, input) : await externalDraftReceipt(scope, input);
  await verifyDraftParties(scope, receipt);
  const reference = await verifyDraftReference(scope, input, receipt);
  return recordDraft(scope, input, { ...receipt, ...invoiceBatch }, reference, { userId, fingerprint });
}

export async function saveSackIntakeDraft(companyId: number, userId: string, raw: unknown) {
  const input = sackIntakeDraftSchema.parse(raw);
  return db.transaction((tx) => saveSackIntakeDraftTx(tx, companyId, userId, input));
}

export async function listSackIntakes(companyId: number, raw: unknown) {
  const { limit, offset, status } = sackIntakeListSchema.parse(raw);
  const records = await db
    .select({
      id: retailStockOperations.id,
      type: retailStockOperations.operationType,
      metadata: sql<
        Record<string, unknown>
      >`${retailStockOperations.metadata} - 'contents' - 'batches' - 'allocation' - 'fingerprint'`,
      createdAt: retailStockOperations.createdAt,
    })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        status ? sql`${retailStockOperations.metadata}->>'status' = ${status}` : undefined,
        sql`${retailStockOperations.operationType} IN ('sack_intake_draft','pending_sack')`
      )
    )
    .orderBy(desc(retailStockOperations.id))
    .limit(limit + 1)
    .offset(offset);
  return {
    rows: records.slice(0, limit).map((row) => ({ ...row.metadata, operationId: row.id, createdAt: row.createdAt })),
    nextOffset: records.length > limit ? offset + limit : null,
  };
}

export async function getSackIntake(companyId: number, operationId: number) {
  const [row] = await db
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.id, operationId),
        sql`${retailStockOperations.operationType} IN ('sack_intake_draft','pending_sack')`
      )
    )
    .limit(1);
  if (!row) return null;
  let existingPayableVoucherId: number | null = null;
  if (row.metadata.sourceType === "factory" && row.operationType === kind) {
    const [original] = await db
      .select({ id: accountingPostingRequests.voucherId })
      .from(accountingPostingRequests)
      .where(
        and(
          eq(accountingPostingRequests.companyId, companyId),
          eq(accountingPostingRequests.sourceType, "retail-pending-sack"),
          eq(accountingPostingRequests.sourceId, String(row.id)),
          eq(accountingPostingRequests.idempotencyKey, `retail-pending-sack:${companyId}:${row.id}`)
        )
      )
      .limit(1);
    existingPayableVoucherId = original?.id ?? null;
  }
  return { ...row.metadata, operationId: row.id, createdAt: row.createdAt, existingPayableVoucherId };
}

export async function listFactorySackReservations(companyId: number) {
  const records = await db
    .select({
      id: retailStockOperations.id,
      reference: retailStockOperations.referenceId,
      metadata: retailStockOperations.metadata,
    })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.operationType, "sack_source_reservation"),
        sql`NOT EXISTS (SELECT 1 FROM retail_stock_operations AS intake WHERE intake.company_id = ${companyId}
      AND intake.operation_type IN ('sack_intake_draft','pending_sack')
      AND COALESCE(intake.metadata->>'status','') <> 'discarded'
      AND intake.metadata->>'reservationId' = ${retailStockOperations.id}::text)`
      )
    )
    .orderBy(desc(retailStockOperations.id))
    .limit(100);
  return records.map((row) => ({
    reservationId: row.id,
    sackReference: row.reference,
    supplierId: row.metadata.supplierId,
    locationId: row.metadata.receivingLocationId,
    totalCost: row.metadata.payableCost ?? row.metadata.goodsCost,
    factoryCompanyId: row.metadata.factoryCompanyId,
  }));
}

/** Abandon only an unposted intake; keep immutable evidence and release the
 * reservation for a new intake draft. No receipt or voucher is reversed here. */
export async function discardSackIntakeDraft(companyId: number, operationId: number, userId: string, raw: unknown) {
  const input = discardSackIntakeSchema.parse(raw);
  return db.transaction(async (tx) => {
    await assertTransactionCompanyScope(tx, companyId);
    await lockSackReceiptNamespaceTx(tx, companyId);
    const [record] = await tx
      .select()
      .from(retailStockOperations)
      .where(
        and(
          eq(retailStockOperations.companyId, companyId),
          eq(retailStockOperations.id, operationId),
          eq(retailStockOperations.operationType, kind)
        )
      )
      .limit(1)
      .for("update");
    if (!record) throw new Error("Sack intake not found");
    const meta = record.metadata;
    if (meta.status === "discarded" && meta.discardedVersion === input.expectedVersion) {
      return { operationId, status: "discarded", version: meta.version, replayed: true };
    }
    if (meta.status !== "draft" || meta.accountingStatus !== "not_posted" || meta.voucherId !== null) {
      throw new Error("Only unposted sack intake drafts can be discarded");
    }
    const [posting] = await tx
      .select({ id: accountingPostingRequests.voucherId })
      .from(accountingPostingRequests)
      .where(
        and(
          eq(accountingPostingRequests.companyId, companyId),
          eq(accountingPostingRequests.idempotencyKey, `retail-pending-sack:${companyId}:${record.id}`)
        )
      )
      .limit(1);
    if (posting) throw Error("A posted invoice is bound to this sack; it cannot be discarded");
    if (meta.version !== input.expectedVersion) throw new Error("Sack intake changed; reopen it before discarding");
    const version = input.expectedVersion + 1;
    await tx
      .update(retailStockOperations)
      .set({
        metadata: {
          ...meta,
          status: "discarded",
          version,
          discardedVersion: input.expectedVersion,
          discardedBy: userId,
          discardedAt: new Date().toISOString(),
        },
      })
      .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, operationId)));
    return { operationId, status: "discarded", version, replayed: false };
  });
}
