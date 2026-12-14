import { retiredFactorySackExclusion } from "./retail-sack-custody/verifiedRetiredFactorySack";
/**
 * Phase 2 receipt intake drafts. A draft is not a supplier purchase and must
 * not contribute to inventory, payable or net position. Confirmed pending
 * receipts are a separate state handled by the posting workflow.
 */
import { createHash } from "node:crypto";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { accountingPostingRequests, companies, locations, retailStockOperations } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db, type DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { pendingSackReceiptSchema } from "./retail-sack-custody/retailPendingSackService";
import { normalizeCurrencyCode, validateHistoricalRate } from "../accounting/currencyAmounts";
import { lockSackReceiptNamespaceTx } from "./retail-sack-custody/retailSackReceiptReferenceGuard";

export const SACK_INTAKE_DRAFT = "sack_intake_draft";
const kind = SACK_INTAKE_DRAFT;
const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const externalDraft = pendingSackReceiptSchema.extend({ sourceType: z.literal("external") });
const factoryDraft = z.strictObject({
  sourceType: z.literal("factory"),
  idempotencyKey: z.string().trim().min(12).max(191),
  reservationId: id,
});
export const sackIntakeDraftSchema = z.discriminatedUnion("sourceType", [externalDraft, factoryDraft]);
export const discardSackIntakeSchema = z.strictObject({ expectedVersion: z.number().int().nonnegative() });
export const sackIntakeListSchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
});
const fingerprintOf = (input: unknown) => createHash("sha256").update(JSON.stringify(input)).digest("hex");

const reservationSchema = z.object({
  factoryCompanyId: id,
  retailCompanyId: id,
  supplierId: id,
  baleType: z.string().optional(),
  articleCode: z.string().optional(),
  receivingLocationId: id,
  sourceClaimId: id,
  baleReference: z.string().min(1),
  goodsCost: z.string().regex(/^\d{1,18}\.\d{2}$/),
  sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  orderId: id,
  dispatchId: id,
  baleId: id,
  financialId: id,
  revision: id,
  allocationVersion: z.literal(1).optional(),
  orderChargeCost: z.string().optional(),
  orderChargeFingerprint: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  billableChargeCost: z
    .string()
    .regex(/^\d{1,14}\.\d{2}$/)
    .optional(),
  discountCost: z
    .string()
    .regex(/^\d{1,14}\.\d{2}$/)
    .optional(),
  payableCost: z
    .string()
    .regex(/^\d{1,14}\.\d{2}$/)
    .optional(),
});
type DraftScope = { tx: DbTransaction; companyId: number };
type DraftInput = z.infer<typeof sackIntakeDraftSchema>;
type Receipt = Record<string, unknown>;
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

async function factoryDraftReceipt({ tx, companyId }: DraftScope, input: z.infer<typeof factoryDraft>) {
  const [source] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.id, input.reservationId),
        eq(retailStockOperations.operationType, "sack_source_reservation")
      )
    )
    .limit(1)
    .for("update");
  if (!source) throw new Error("Factory reservation not found");
  const meta = source.metadata;
  const parsed = reservationSchema.parse(meta);
  if (parsed.retailCompanyId !== companyId || parsed.factoryCompanyId === companyId) {
    throw new Error("Factory reservation company mismatch");
  }
  const [used] = await tx
    .select({ id: retailStockOperations.id })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        sql`${retailStockOperations.operationType} IN ('sack_intake_draft','pending_sack')`,
        sql`COALESCE(${retailStockOperations.metadata}->>'status','') <> 'discarded'`,
        sql`${retailStockOperations.metadata}->>'reservationId' = ${String(source.id)}`
      )
    )
    .limit(1);
  if (used) throw new Error("Factory reservation already has a sack intake");
  return {
    ...parsed,
    reservationId: source.id,
    supplierId: parsed.supplierId,
    locationId: parsed.receivingLocationId,
    sackReference: parsed.baleReference,
    totalCost: parsed.payableCost ?? parsed.goodsCost,
    currency: "USD",
    exchangeRate: "1",
    invoiceDate: await companyBusinessDate(companyId, tx),
    invoiceReference: "",
  };
}

async function externalDraftReceipt({ tx, companyId }: DraftScope, input: z.infer<typeof externalDraft>) {
  const date = new Date(input.invoiceDate + "T00:00:00Z");
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== input.invoiceDate ||
    input.invoiceDate > (await companyBusinessDate(companyId, tx))
  )
    throw new Error("Invalid receipt date");
  if (!new MoneyDecimal(input.totalCost).isFinite()) throw new Error("Invalid sack cost");
  const currency = normalizeCurrencyCode(input.currency);
  const rate =
    currency === "USD" ? new MoneyDecimal(1) : validateHistoricalRate(input.exchangeRate, "Sack receipt exchange rate");
  if (!rate.isFinite() || rate.lte(0) || rate.gte("100000000000000") || rate.toDecimalPlaces(6).isZero())
    throw new Error("Invalid receipt exchange rate");
  return {
    supplierId: input.supplierId,
    locationId: input.locationId,
    baleType: input.baleType,
    articleCode: input.articleCode,
    sackReference: input.sackReference,
    invoiceReference: input.invoiceReference,
    invoiceDate: input.invoiceDate,
    totalCost: input.totalCost,
    currency,
    exchangeRate: rate.toFixed(6),
  };
}

async function verifyDraftParties({ tx, companyId }: DraftScope, receipt: Receipt) {
  const [supplier] = await tx
    .select({ id: companyScopedSuppliers.id })
    .from(companyScopedSuppliers)
    .where(
      and(
        eq(companyScopedSuppliers.companyId, companyId),
        eq(companyScopedSuppliers.id, Number(receipt.supplierId)),
        eq(companyScopedSuppliers.active, true),
        isNull(companyScopedSuppliers.deletedAt)
      )
    )
    .limit(1);
  const [location] = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(
      and(
        eq(locations.companyId, companyId),
        eq(locations.id, Number(receipt.locationId)),
        eq(locations.active, true),
        isNull(locations.deletedAt)
      )
    )
    .limit(1);
  if (!supplier || !location) throw new Error("Supplier and receiving location must be active in this company");
}

async function verifyDraftReference({ tx, companyId }: DraftScope, input: DraftInput, receipt: Receipt) {
  const reference = String(receipt.sackReference).trim();
  const [duplicate] = await tx
    .select({ id: retailStockOperations.id })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        sql`${retailStockOperations.operationType} IN ('sack_intake_draft','pending_sack','supplier_purchase')`,
        retiredFactorySackExclusion(
          companyId,
          input.sourceType === "factory"
            ? {
                factoryCompanyId: id.parse(receipt.factoryCompanyId),
                baleId: id.parse(receipt.baleId),
                financialId: id.parse(receipt.financialId),
                revision: id.parse(receipt.revision),
              }
            : undefined
        ),
        sql`COALESCE(${retailStockOperations.metadata}->>'status','') <> 'discarded'`,
        sql`lower(trim(${retailStockOperations.metadata}->>'sackReference')) = ${reference.toLowerCase()}`
      )
    )
    .limit(1);
  if (duplicate) throw new Error("Sack reference already has an intake or receipt");
  if (input.sourceType === "external") {
    const [reserved] = await tx
      .select({ id: retailStockOperations.id })
      .from(retailStockOperations)
      .where(
        and(
          eq(retailStockOperations.companyId, companyId),
          eq(retailStockOperations.operationType, "sack_source_reservation"),
          sql`lower(trim(${retailStockOperations.referenceId})) = ${reference.toLowerCase()}`
        )
      )
      .limit(1);
    if (reserved) throw new Error("Use the existing Factory reservation instead");
  }
  return reference;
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
  const { limit, offset } = sackIntakeListSchema.parse(raw);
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
