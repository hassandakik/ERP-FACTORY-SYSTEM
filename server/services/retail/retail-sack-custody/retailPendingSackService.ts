/**
 * Pending sack transaction foundation. Intentionally not registered as an HTTP
 * route until factory-source reconciliation, submission, reversals and access
 * control are integrated and tested. Do not expose external receipt creation
 * for a factory-linked supplier without resolving its existing payable first.
 */
import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { companies, locations, retailStockOperations } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db, type DbTransaction } from "../../../db";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { postBalancedVoucherTx } from "../../accounting/centralPostingEngine";
import {
  normalizeCurrencyCode,
  normalizeVoucherEntryAmounts,
  validateHistoricalRate,
} from "../../accounting/currencyAmounts";
import { createDatabasePostingDependencies } from "../../accounting/database-posting-dependencies/databasePostingDependencies";
import { ensureFirstRetailSupplierOpeningTx } from "./ensureFirstRetailSupplierOpeningTx";
import { retailSystemAccountIdTx, type RetailJournalActor } from "./retailLedgerPosting";
import { retailSupplierPurchaseSchema } from "../retail-supplier-purchase/parseRetailSupplierPurchase";
import { allocateRetailSackCost } from "./retailSackCostAllocation.mjs";
import { assertSackReferenceUnclaimedTx, lockSackReceiptNamespaceTx } from "./retailSackReceiptReferenceGuard";

export const RETAIL_PENDING_SACK_ACCOUNT = "RETAIL-PENDING-SACK";
const operationType = "pending_sack";
const dependencies = createDatabasePostingDependencies();
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const identity = z.string().trim().min(1).max(100);
const positiveId = z.number().int().positive();
const money = z.string().regex(/^\d{1,14}(?:\.\d{1,6})?$/);

export const pendingSackReceiptSchema = z.strictObject({
  idempotencyKey: z.string().trim().min(12).max(191),
  supplierId: positiveId,
  locationId: positiveId,
  baleType: z.string().trim().min(1).max(240).optional(),
  articleCode: z.string().trim().min(1).max(191).optional(),
  sackReference: identity.refine((value) => !/^SACK-ID-/i.test(value), "Reserved sack reference"),
  invoiceReference: identity,
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  currency: z.string().trim().length(3).default("USD"),
  exchangeRate: z.union([z.string(), z.number()]).optional(),
  totalCost: money,
});

export const pendingSackLineSchema = retailSupplierPurchaseSchema.shape.lines.element
  .omit({ costPrice: true })
  .strict();
export const pendingSackContentsSchema = z.strictObject({
  expectedVersion: z.number().int().nonnegative(),
  // The caller may append validated spreadsheet rows, then save a complete
  // snapshot using the current version. Cost is deliberately not client input.
  lines: z.array(pendingSackLineSchema).max(50000),
});
type DraftLine = z.infer<typeof pendingSackLineSchema>;
export const pendingSackStoredMetadata = z
  .object({
    status: z.literal("pending"),
    version: z.number().int().nonnegative(),
    supplierId: positiveId,
    locationId: positiveId,
    baseTotal: money,
    sackReference: z.string().trim().min(1).max(191),
    invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    voucherId: positiveId.nullable(),
    pendingAccountId: positiveId.nullable(),
    contents: z.array(pendingSackLineSchema).max(50000),
  })
  .passthrough();

/**
 * External supplier only. No stock quantities or catalog entries are created.
 * Receipt identity, payable and pending inventory are committed together.
 * Caller must enforce the supplier is external and location write permission.
 * An invoice reference represents one physical receipt in this initial path;
 * multi-sack invoices require a dedicated partial-delivery identity.
 */
type ReceiptInput = z.infer<typeof pendingSackReceiptSchema>;
type ReceiptScope = { tx: DbTransaction; companyId: number; input: ReceiptInput; actor: RetailJournalActor };
type ReceiptAmounts = ReturnType<typeof receiptAmounts>;
function receiptCurrency(input: ReceiptInput) {
  const parsedDate = new Date(input.invoiceDate + "T00:00:00Z");
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== input.invoiceDate) {
    throw new Error("Invalid invoice date");
  }
  const currency = normalizeCurrencyCode(input.currency);
  const rate = (
    currency === "USD"
      ? new Decimal(1)
      : validateHistoricalRate(input.exchangeRate, "Supplier invoice currency units per USD")
  ).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
  if (!rate.isFinite() || rate.lte(0) || rate.gte("100000000000000")) {
    throw new Error("Unsupported sack exchange rate");
  }
  const totalCost = new Decimal(input.totalCost).toFixed(6);
  const rateString = rate.toFixed(6);
  const fingerprint = hash({ ...input, currency, exchangeRate: rateString, totalCost });
  return { currency, totalCost, rateString, fingerprint };
}

function receiptAmounts(input: ReceiptInput) {
  const { currency, totalCost, rateString, fingerprint } = receiptCurrency(input);
  const amounts = (debit: boolean) =>
    normalizeVoucherEntryAmounts({
      transactionCurrency: currency,
      baseCurrency: "USD",
      transactionDebitAmount: debit ? totalCost : "0",
      transactionCreditAmount: debit ? "0" : totalCost,
      historicalRate: rateString,
    });
  const hasCost = new Decimal(totalCost).gt(0);
  const debit = hasCost ? amounts(true) : null;
  const credit = hasCost ? amounts(false) : null;
  const baseTotal = debit?.baseDebitAmount ?? "0.000000";
  if (!money.safeParse(baseTotal).success) throw new Error("Sack value exceeds supported base ledger precision");
  if (new Decimal(totalCost).gt(0) && new Decimal(baseTotal).toDecimalPlaces(2).isZero()) {
    throw new Error("Sack value is below supported ledger precision");
  }
  return { currency, totalCost, rateString, fingerprint, debit, credit, baseTotal };
}

async function readReceiptReplay({ tx, companyId, input }: ReceiptScope, fingerprint: string) {
  // Same company lock as the existing supplier purchase operation.
  await lockSackReceiptNamespaceTx(tx, companyId);
  const [company] = await tx
    .select({ companyType: companies.companyType })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  if (company?.companyType !== "retail") throw new Error("Retail company required");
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
    if (previous.operationType !== operationType || previous.metadata.fingerprint !== fingerprint) {
      throw new Error("Request ID was already used for a different receipt");
    }
    return { operationId: previous.id, replayed: true, ...previous.metadata };
  }
}

async function verifyReceiptParties({ tx, companyId, input }: ReceiptScope) {
  await assertSackReferenceUnclaimedTx(tx, companyId, input.sackReference, "ordinary-receipt");
  const [supplier] = await tx
    .select({ id: companyScopedSuppliers.id })
    .from(companyScopedSuppliers)
    .where(
      and(
        eq(companyScopedSuppliers.companyId, companyId),
        eq(companyScopedSuppliers.id, input.supplierId),
        eq(companyScopedSuppliers.active, true),
        sql`${companyScopedSuppliers.deletedAt} IS NULL`
      )
    )
    .limit(1);
  if (!supplier) throw new Error("Supplier is not active in this company");
  const [location] = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(and(eq(locations.companyId, companyId), eq(locations.id, input.locationId), eq(locations.active, true)))
    .limit(1);
  if (!location) throw new Error("Receiving location is not active in this company");
}

async function reserveExternalReceipt({ tx, companyId, input, actor }: ReceiptScope) {
  const [duplicate] = await tx
    .select({ id: retailStockOperations.id })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        inArray(retailStockOperations.operationType, [operationType, "supplier_purchase", "sack_intake_draft"]),
        sql`(${retailStockOperations.operationType} <> 'sack_intake_draft' OR (${retailStockOperations.metadata}->>'status' = 'draft' AND ${retailStockOperations.metadata}->>'invoiceBatchId' IS NOT NULL))`,
        sql`(lower(trim(${retailStockOperations.metadata}->>'sackReference')) = lower(${input.sackReference})
        OR (${retailStockOperations.metadata}->>'supplierId' = ${String(input.supplierId)}
        AND (lower(trim(${retailStockOperations.referenceId})) = lower(${input.invoiceReference})
          OR (${retailStockOperations.operationType} = 'sack_intake_draft' AND lower(trim(${retailStockOperations.metadata}->>'invoiceReference')) = lower(${input.invoiceReference})))))`
      )
    )
    .limit(1);
  if (duplicate) throw new Error("Sack or supplier invoice already received");
  const today = await companyBusinessDate(companyId, tx);
  if (input.invoiceDate > today) throw new Error("Invoice date cannot be in the future");
  const opening = await ensureFirstRetailSupplierOpeningTx(tx, companyId, input.invoiceDate, today, actor);
  if (input.invoiceDate < opening) throw new Error("Invoice date precedes inventory opening");
  const [operation] = await tx
    .insert(retailStockOperations)
    .values({
      companyId,
      operationType,
      idempotencyKey: input.idempotencyKey,
      referenceId: input.invoiceReference,
      createdBy: actor.userId,
      metadata: {},
    })
    .returning({ id: retailStockOperations.id });
  if (!operation) throw new Error("Pending receipt was not created");
  return operation;
}

async function postExternalReceipt(
  { tx, companyId, input, actor }: ReceiptScope,
  operation: { id: number },
  { debit, credit, currency, rateString }: ReceiptAmounts
) {
  let voucherId: number | null = null;
  let pendingAccountId: number | null = null;
  if (debit && credit) {
    pendingAccountId = await retailSystemAccountIdTx(tx, companyId, RETAIL_PENDING_SACK_ACCOUNT);
    const posting = await postBalancedVoucherTx(
      tx,
      {
        voucher: {
          companyId,
          locationId: input.locationId,
          voucherNumber: `RETAIL-SACK-${operation.id}`,
          voucherType: "Journal",
          voucherDate: input.invoiceDate,
          totalAmount: debit.debitAmount,
          optional: false,
          currency,
          exchangeRate: rateString,
          sourceModule: "Retail",
          description: `Pending sack ${input.sackReference}`,
        },
        entries: [
          { ledgerAccountId: pendingAccountId, ...debit, narration: "Unopened sack inventory" },
          { supplierId: input.supplierId, ...credit, narration: "Supplier payable for sack" },
        ],
        source: {
          sourceType: "retail-pending-sack",
          sourceId: String(operation.id),
          idempotencyKey: `retail-pending-sack:${companyId}:${operation.id}`,
        },
        actor: { userId: actor.userId, username: actor.username ?? null, reason: "Pending supplier sack receipt" },
      },
      dependencies
    );
    if (posting.replayed) throw new Error("Unexpected pending receipt accounting replay");
    voucherId = posting.voucher.id;
  }
  return { voucherId, pendingAccountId };
}

async function saveExternalReceipt(
  { tx, companyId, input }: ReceiptScope,
  operation: { id: number },
  { fingerprint, currency, rateString, totalCost, baseTotal }: ReceiptAmounts,
  { voucherId, pendingAccountId }: Awaited<ReturnType<typeof postExternalReceipt>>
) {
  const metadata = {
    fingerprint,
    receiptKind: "external",
    status: "pending",
    version: 0,
    sackCode: `SACK-ID-${operation.id}`,
    sackReference: input.sackReference,
    supplierId: input.supplierId,
    locationId: input.locationId,
    baleType: input.baleType,
    articleCode: input.articleCode,
    invoiceReference: input.invoiceReference,
    invoiceDate: input.invoiceDate,
    currency,
    exchangeRate: rateString,
    totalCost,
    baseTotal,
    voucherId,
    pendingAccountId,
    contents: [] as DraftLine[],
  };
  await tx
    .update(retailStockOperations)
    .set({ metadata })
    .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, operation.id)));
  return { operationId: operation.id, replayed: false, ...metadata };
}

export async function receiveExternalPendingSack(companyId: number, actor: RetailJournalActor, raw: unknown) {
  const input = pendingSackReceiptSchema.parse(raw);

  const amounts = receiptAmounts(input);
  return db.transaction(async (tx) => {
    const scope = { tx, companyId, actor, input };
    const previous = await readReceiptReplay(scope, amounts.fingerprint);
    if (previous) return previous;
    await verifyReceiptParties(scope);
    const operation = await reserveExternalReceipt(scope);
    const posting = await postExternalReceipt(scope, operation, amounts);
    return saveExternalReceipt(scope, operation, amounts, posting);
  });
}

/** Save draft contents without any financial or stock movement. The HTTP
 * boundary must enforce location write permission and validate uploaded media. */
export async function savePendingSackContents(companyId: number, operationId: number, raw: unknown) {
  const input = pendingSackContentsSchema.parse(raw);
  return db.transaction(async (tx) => {
    const [operation] = await tx
      .select()
      .from(retailStockOperations)
      .where(
        and(
          eq(retailStockOperations.companyId, companyId),
          eq(retailStockOperations.id, operationId),
          eq(retailStockOperations.operationType, operationType)
        )
      )
      .limit(1)
      .for("update");
    if (!operation) throw new Error("Pending sack not found");
    const meta = pendingSackStoredMetadata.parse(operation.metadata);
    if (meta.version !== input.expectedVersion) throw new Error("Sack contents changed; reload before editing");
    const allocation = input.lines.length ? allocateRetailSackCost(meta.baseTotal, input.lines) : null;
    const metadata = { ...operation.metadata, contents: input.lines, version: meta.version + 1 };
    await tx
      .update(retailStockOperations)
      .set({ metadata })
      .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, operationId)));
    return { operationId, version: meta.version + 1, allocation };
  });
}
