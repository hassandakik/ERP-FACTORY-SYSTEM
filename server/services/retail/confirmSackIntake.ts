import { retiredFactorySackExclusion, verifiedRetiredFactorySack } from "./verifiedRetiredFactorySack";
/**
 * Phase 2: promote a durable intake to financially confirmed Pending.
 * All source checks, supplier posting and status update share one transaction.
 * The HTTP activation switch remains off until database regression approval.
 */
import { createHash } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { accountingPostingRequests, companies, locations, retailStockOperations } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db, type DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { resultRows } from "../../lib/queryResult";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { companyClosedThroughTx } from "../accounting/voucherCorrectionHelpers";
import { postBalancedVoucherTx } from "../accounting/centralPostingEngine";
import { createDatabasePostingDependencies } from "../accounting/databasePostingDependencies";
import {
  normalizeCurrencyCode,
  normalizeVoucherEntryAmounts,
  validateHistoricalRate,
} from "../accounting/currencyAmounts";
import { ensureFirstRetailSupplierOpeningTx } from "./ensureFirstRetailSupplierOpeningTx";
import { RETAIL_PENDING_SACK_ACCOUNT, pendingSackLineSchema } from "./retailPendingSackService";
import { validateSackCatalogTx, validateSackContentMediaTx } from "./validateSackContentsTx";
import { retailSystemAccountIdTx, type RetailJournalActor } from "./retailLedgerPosting";
import { assertSackReferenceUnclaimedTx, lockSackReceiptNamespaceTx } from "./retailSackReceiptReferenceGuard";
import { reserveFactorySackSourceTx } from "./reserveFactorySackSourceTx";
import { assertOriginalSackReceiptAssetTx } from "./assertSackPendingAssetTx";
import { readFactorySackSourceTx } from "./readFactorySackSourceTx";

const deps = createDatabasePostingDependencies();
const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const expectedVersion = z.number().int().nonnegative();
export const confirmSackIntakeSchema = z.union([
  z.strictObject({ expectedVersion, confirmNewPayable: z.literal(true) }),
  z.strictObject({ expectedVersion, bookSourcePayable: z.literal(true) }),
  z.strictObject({ expectedVersion, adoptPayableVoucherId: id, confirmExistingPayable: z.literal(true) }),
]);
export const sackConfirmationEnabled = () => process.env.RETAIL_SACK_CONFIRMATION_ENABLED === "true";
const metaSchema = z
  .object({
    status: z.enum(["draft", "awaiting_receipt"]),
    accountingStatus: z.enum(["not_posted", "posted"]),
    voucherId: id.nullable(),
    version: z.number().int().nonnegative(),
    sourceType: z.enum(["external", "factory"]),
    supplierId: id,
    locationId: id,
    sackReference: z.string().trim().min(1).max(191),
    invoiceReference: z.string().max(100),
    invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    currency: z.string().length(3),
    exchangeRate: z.string(),
    totalCost: z.string().regex(/^\d{1,14}(?:\.\d{1,6})?$/),
    reservationId: id.optional(),
    factoryCompanyId: id.optional(),
  })
  .passthrough();
const reservationSchema = z.object({
  factoryCompanyId: id,
  retailCompanyId: id,
  customerId: id,
  supplierId: id,
  receivingLocationId: id,
  orderId: id,
  dispatchId: id,
  baleId: id,
  revision: id,
  financialId: id,
  sourceClaimId: id,
  sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  goodsCost: z.string(),
  baleReference: z.string().min(1),
  allocationVersion: z.literal(1).optional(),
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

type IntakeMetadata = z.infer<typeof metaSchema>;
type Reservation = z.infer<typeof reservationSchema>;
type IntakeRow = typeof retailStockOperations.$inferSelect;
type Confirmation = {
  tx: DbTransaction;
  companyId: number;
  operationId: number;
  actor: RetailJournalActor;
  expectedVersion: number;
  book: boolean;
  adopt: number | null;
  mode: string;
};
type Intake = Confirmation & { row: IntakeRow; meta: IntakeMetadata };
async function lockIntake({ tx, companyId, operationId }: Confirmation) {
  await assertTransactionCompanyScope(tx, companyId);
  await lockSackReceiptNamespaceTx(tx, companyId);
  const [row] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.id, operationId),
        inArray(retailStockOperations.operationType, ["sack_intake_draft", "pending_sack"])
      )
    )
    .limit(1)
    .for("update");
  if (!row) throw new Error("Sack intake not found");
  return row;
}

function isConfirmationReplay(row: IntakeRow, { expectedVersion, mode, adopt, book }: Confirmation) {
  const confirmReplay =
    row.operationType === "pending_sack" &&
    row.metadata.confirmedVersion === expectedVersion &&
    (row.metadata.confirmationMode ?? "confirm") === mode &&
    (!adopt || row.metadata.voucherId === adopt);
  const bookReplay =
    book && row.metadata.status === "awaiting_receipt" && row.metadata.bookedVersion === expectedVersion;
  return confirmReplay || bookReplay;
}

async function replayConfirmation({ tx, companyId, operationId }: Confirmation, row: IntakeRow) {
  // A retry must still pass current cross-company authorization.
  if (row.metadata.sourceType === "factory") {
    const { requireAuthorizedSackPairTx } = await import("./factoryRetailSackPair");
    await requireAuthorizedSackPairTx(tx, {
      retailCompanyId: companyId,
      factoryCompanyId: id.parse(row.metadata.factoryCompanyId),
    });
  }
  return { ...row.metadata, operationId, replayed: true };
}

function readDraftMetadata(row: IntakeRow, { expectedVersion, book, adopt }: Confirmation) {
  if (row.operationType !== "sack_intake_draft") throw new Error("Sack already confirmed; reload the current receipt");
  const meta = metaSchema.parse(row.metadata);
  if (meta.version !== expectedVersion) throw new Error("Sack intake changed; reload before confirming");
  if ((book || adopt) && meta.sourceType !== "factory")
    throw Error("Only a source-bound Factory invoice can be booked or adopted");
  assertDraftPostingState(meta, adopt);
  return meta;
}

function assertDraftPostingState(meta: IntakeMetadata, adopt: number | null) {
  if (meta.status === "awaiting_receipt" && (!adopt || meta.accountingStatus !== "posted" || meta.voucherId !== adopt))
    throw Error("This invoice is already booked; adopt its original payable when receiving the sack");
  if (meta.status === "draft" && (meta.accountingStatus !== "not_posted" || meta.voucherId !== null))
    throw Error("Draft posting metadata is inconsistent");
}

async function verifyOriginalPayable({ tx, companyId, operationId, adopt }: Confirmation) {
  const [originalMarker] = await tx
    .select()
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, companyId),
        eq(accountingPostingRequests.idempotencyKey, `retail-pending-sack:${companyId}:${operationId}`)
      )
    )
    .limit(1)
    .for("update");
  if (originalMarker && !adopt)
    throw Error("Existing source posting found; review the original voucher before adopting it");
  if (
    adopt &&
    (!originalMarker ||
      originalMarker.voucherId !== adopt ||
      originalMarker.sourceType !== "retail-pending-sack" ||
      originalMarker.sourceId !== String(operationId))
  )
    throw Error("Selected payable is not the original engine posting for this Factory intake");
}

async function lockReceiptParties({ tx, companyId, meta }: Intake) {
  const [company] = await tx
    .select()
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.active, true)))
    .limit(1);
  if (!company || company.companyType !== "retail" || company.baseCurrency !== "USD")
    throw new Error("Active USD Retail company required");
  const [supplier] = await tx
    .select({ id: companyScopedSuppliers.id, openingBalance: companyScopedSuppliers.openingBalance })
    .from(companyScopedSuppliers)
    .where(
      and(
        eq(companyScopedSuppliers.companyId, companyId),
        eq(companyScopedSuppliers.id, meta.supplierId),
        eq(companyScopedSuppliers.active, true),
        isNull(companyScopedSuppliers.deletedAt)
      )
    )
    .limit(1)
    .for("update");
  const [location] = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(
      and(
        eq(locations.companyId, companyId),
        eq(locations.id, meta.locationId),
        eq(locations.active, true),
        isNull(locations.deletedAt)
      )
    )
    .limit(1);
  if (!supplier || !location) throw new Error("Supplier and receiving location must be active");
  return supplier;
}

async function readFactoryReservation(
  { tx, companyId, meta, adopt, row }: Intake,
  supplier: Awaited<ReturnType<typeof lockReceiptParties>>
) {
  if (!meta.reservationId || !meta.factoryCompanyId) throw new Error("Missing Factory reservation");
  // The frozen dispatch is USD. A changed draft must never convert its
  // goods price as though it were a foreign-currency supplier invoice.
  if (meta.currency !== "USD" || !new MoneyDecimal(meta.exchangeRate).eq(1))
    throw new Error("Factory sack currency and rate must match the posted USD source");
  // Opening balances have no physical receipt allocation. Even a credit
  // with no current vouchers can already contain the dispatched goods.
  if (!adopt && !new MoneyDecimal(supplier.openingBalance ?? "0").isZero())
    throw new Error("Supplier opening balance requires source reconciliation before Factory sack confirmation");
  const [reservation] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.id, meta.reservationId),
        eq(retailStockOperations.operationType, "sack_source_reservation")
      )
    )
    .limit(1);
  const draftProof = createHash("sha256")
    .update(
      JSON.stringify({
        sourceType: "factory",
        idempotencyKey: row.idempotencyKey,
        reservationId: meta.reservationId,
      })
    )
    .digest("hex");
  if (row.metadata.fingerprint !== draftProof)
    throw Error("Original intake request is not bound to this Factory reservation");
  if (!reservation) throw new Error("Factory reservation not found");
  const source = reservationSchema.parse(reservation.metadata);
  return { source, reservationId: reservation.id };
}

function assertReservationIdentity(source: Reservation, companyId: number, meta: IntakeMetadata) {
  const sharedFields = [
    "factoryCompanyId",
    "supplierId",
    "baleId",
    "financialId",
    "revision",
    "sourceFingerprint",
    "orderId",
    "dispatchId",
    "sourceClaimId",
  ] as const;
  const matches = sharedFields.every((field) => source[field] === meta[field]);
  if (
    !matches ||
    source.retailCompanyId !== companyId ||
    source.receivingLocationId !== meta.locationId ||
    source.baleReference !== meta.sackReference ||
    !new MoneyDecimal(source.payableCost ?? source.goodsCost).eq(meta.totalCost)
  ) {
    throw new Error("Factory reservation and intake do not reconcile");
  }
}

async function verifyFactoryClaim({ tx, companyId }: Intake, source: Reservation, reservationId: number) {
  const proof = await reserveFactorySackSourceTx(tx, {
    factoryCompanyId: source.factoryCompanyId,
    retailCompanyId: companyId,
    customerId: source.customerId,
    supplierId: source.supplierId,
    receivingLocationId: source.receivingLocationId,
    orderId: source.orderId,
    dispatchId: source.dispatchId,
    baleId: source.baleId,
    expectedRevision: source.revision,
    expectedSourceFingerprint: source.sourceFingerprint,
    expectedPayableCost: source.payableCost ?? source.goodsCost,
    expectedOrderChargeFingerprint: source.orderChargeFingerprint,
  });
  if (
    !proof.replayed ||
    proof.destinationReservationId !== reservationId ||
    proof.sourceClaimId !== source.sourceClaimId
  ) {
    throw new Error("Factory source claim changed");
  }
}

async function verifyFactoryCharges({ tx, companyId, meta, actor }: Intake, source: Reservation) {
  await assertTransactionCompanyScope(tx, source.factoryCompanyId);
  const dispatch = await readFactorySackSourceTx(
    tx,
    {
      companyId: source.factoryCompanyId,
      orderId: source.orderId,
      dispatchId: source.dispatchId,
      userId: actor.userId,
      username: actor.username ?? actor.userId,
    },
    source.baleId
  );
  if (
    dispatch.payableCost !== (source.payableCost ?? source.goodsCost) ||
    dispatch.billableChargeCost !== (source.billableChargeCost ?? "0.00") ||
    dispatch.discountCost !== (source.discountCost ?? "0.00") ||
    !new MoneyDecimal(dispatch.payableCost).eq(meta.totalCost)
  ) {
    throw new Error("Factory charge allocation differs from the reviewed reservation; reconcile before confirmation");
  }
  await assertTransactionCompanyScope(tx, companyId);
}

async function assertSupplierCreditsLinked({ tx, companyId, meta, adopt }: Intake) {
  // Historical supplier credits without durable source evidence might already
  // include this bale. Do not guess from amounts or names. Only existing
  // source-bound Factory sack credits are distinguishable automatically.
  const [unlinked] = adopt
    ? []
    : resultRows(
        await tx.execute(sql`
        SELECT v.id FROM vouchers v JOIN voucher_entries ve ON ve.voucher_id=v.id
        WHERE v.company_id=${companyId} AND ve.company_id=${companyId}
          AND ve.supplier_id=${meta.supplierId}
          AND v.deleted_at IS NULL AND COALESCE(v.optional,FALSE)=FALSE
          AND COALESCE(ve.credit_amount,0)>0
          AND NOT EXISTS(SELECT 1 FROM retail_stock_operations old_receipt WHERE old_receipt.company_id=${companyId}
            AND old_receipt.metadata->>'voucherId'=v.id::text AND old_receipt.metadata->>'supplierId'=ve.supplier_id::text
            AND ${verifiedRetiredFactorySack(companyId, sql`old_receipt.id`)} )
          AND NOT EXISTS (
            SELECT 1 FROM retail_stock_operations r
            JOIN retail_stock_operations reservation ON reservation.company_id=r.company_id
              AND reservation.operation_type='sack_source_reservation'
              AND reservation.id::text=r.metadata->>'reservationId'
            JOIN accounting_posting_requests p ON p.company_id=r.company_id
              AND p.voucher_id=v.id
              AND p.source_type='retail-pending-sack'
              AND p.source_id=r.id::text
              AND p.idempotency_key='retail-pending-sack:'||r.company_id::text||':'||r.id::text
            WHERE r.company_id=${companyId}
              AND ((r.operation_type='pending_sack' AND r.metadata->>'status' IN ('pending','submitted'))
                OR (r.operation_type='sack_intake_draft' AND r.metadata->>'status'='awaiting_receipt'))
              AND r.metadata->>'receiptKind'='factory'
              AND r.metadata->>'accountingStatus'='posted'
              AND r.metadata->>'voucherId'=v.id::text
              AND r.metadata->>'supplierId'=ve.supplier_id::text
              AND reservation.metadata->>'supplierId'=ve.supplier_id::text
              AND reservation.metadata->>'retailCompanyId'=r.company_id::text
              AND reservation.metadata->>'factoryCompanyId'=r.metadata->>'factoryCompanyId'
              AND reservation.metadata->>'baleReference'=r.metadata->>'sackReference'
              AND reservation.metadata->>'sourceClaimId' IS NOT NULL
              AND reservation.metadata->>'sourceFingerprint' ~ '^[a-f0-9]{64}$'
              AND v.voucher_number='RETAIL-SACK-'||r.id::text
              AND v.source_module='Retail' AND v.voucher_type='Journal'
              AND v.posted_by_engine=TRUE AND v.reversal_of_voucher_id IS NULL
          )
          AND NOT EXISTS (
            SELECT 1 FROM retail_stock_operations reversal
            JOIN retail_stock_operations payment ON payment.company_id=reversal.company_id
              AND payment.operation_type='sack_cash_payment' AND payment.id::text=reversal.metadata->>'paymentId'
            JOIN accounting_posting_requests apr ON apr.company_id=v.company_id AND apr.voucher_id=v.id
              AND apr.source_type='sack-cash-retail-reversal' AND apr.source_id=payment.id::text
              AND apr.idempotency_key=apr.source_type||':'||apr.source_id
            WHERE reversal.company_id=v.company_id AND reversal.operation_type='sack_cash_reversal'
              AND payment.metadata->>'retailCompanyId'=v.company_id::text AND reversal.metadata->>'retailCompanyId'=v.company_id::text
              AND reversal.metadata->>'factoryCompanyId'=payment.metadata->>'factoryCompanyId'
              AND reversal.metadata->>'supplierId'=ve.supplier_id::text AND payment.metadata->>'supplierId'=ve.supplier_id::text
              AND reversal.metadata->>'retailVoucherId'=v.id::text AND payment.metadata->>'retailVoucherId'=v.reversal_of_voucher_id::text
              AND v.voucher_number='RETAIL-SACK-CASH-RR-'||payment.id::text AND v.source_module='Retail' AND v.posted_by_engine=TRUE
          )
          LIMIT 1
      `)
      );
  if (unlinked)
    throw new Error(
      "Existing supplier credit requires source reconciliation before a new Factory payable can be posted"
    );
}

async function readInvoiceReference(intake: Intake, supplier: Awaited<ReturnType<typeof lockReceiptParties>>) {
  const { tx, companyId, meta } = intake;
  if (meta.sourceType === "factory") {
    const { source, reservationId } = await readFactoryReservation(intake, supplier);
    assertReservationIdentity(source, companyId, meta);
    await verifyFactoryClaim(intake, source, reservationId);
    await verifyFactoryCharges(intake, source);
    const invoiceReference = `FACTORY-SACK-${source.factoryCompanyId}-${source.baleId}`;
    await assertSupplierCreditsLinked(intake);
    return invoiceReference;
  }
  await assertSackReferenceUnclaimedTx(tx, companyId, meta.sackReference, "ordinary-receipt");
  const [linked] = await tx
    .select({ id: retailStockOperations.id })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.operationType, "sack_source_reservation"),
        sql`${retailStockOperations.metadata}->>'supplierId'=${String(meta.supplierId)}`
      )
    )
    .limit(1);
  if (linked) throw new Error("Use the verified Factory reservation for this linked supplier");
  return meta.invoiceReference;
}

async function assertReceiptUnclaimed({ tx, companyId, meta }: Intake, invoiceReference: string) {
  const [duplicate] = await tx
    .select({ id: retailStockOperations.id })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        inArray(retailStockOperations.operationType, ["pending_sack", "supplier_purchase"]),
        retiredFactorySackExclusion(
          companyId,
          meta.sourceType === "factory"
            ? {
                factoryCompanyId: id.parse(meta.factoryCompanyId),
                baleId: id.parse(meta.baleId),
                financialId: id.parse(meta.financialId),
                revision: id.parse(meta.revision),
              }
            : undefined
        ),
        sql`(lower(trim(${retailStockOperations.metadata}->>'sackReference'))=lower(${meta.sackReference})
        OR (${retailStockOperations.metadata}->>'supplierId'=${String(meta.supplierId)}
        AND lower(trim(${retailStockOperations.referenceId}))=lower(${invoiceReference})))`
      )
    )
    .limit(1);
  if (duplicate) throw new Error("Sack or invoice already received; reconcile the existing payable");
}

async function assertReceiptDate({ tx, companyId, meta, adopt, actor }: Intake) {
  const today = await companyBusinessDate(companyId, tx);
  const date = meta.invoiceDate;
  if (date > today) throw new Error("Receipt date cannot be in the future");
  const closedThrough = await companyClosedThroughTx(tx, companyId);
  if (closedThrough && !adopt && date <= closedThrough)
    throw new Error("Receipt date is in a closed accounting period");
  const opening = await ensureFirstRetailSupplierOpeningTx(tx, companyId, date, today, actor);
  if (date < opening) throw new Error("Receipt date precedes Retail inventory opening");
}

function receiptAmount(meta: IntakeMetadata) {
  const currency = normalizeCurrencyCode(meta.currency);
  const rate =
    currency === "USD" ? new MoneyDecimal(1) : validateHistoricalRate(meta.exchangeRate, "Sack receipt exchange rate");
  const total = new MoneyDecimal(meta.totalCost);
  const rateString = rate.toFixed(6);
  return { currency, total, rateString };
}

function journalAmounts({ currency, total, rateString }: ReturnType<typeof receiptAmount>) {
  const amount = total.toFixed(6);
  const debit = normalizeVoucherEntryAmounts({
    transactionCurrency: currency,
    baseCurrency: "USD",
    transactionDebitAmount: amount,
    transactionCreditAmount: "0",
    historicalRate: rateString,
  });
  const credit = normalizeVoucherEntryAmounts({
    transactionCurrency: currency,
    baseCurrency: "USD",
    transactionDebitAmount: "0",
    transactionCreditAmount: amount,
    historicalRate: rateString,
  });
  const baseTotal = debit.baseDebitAmount;
  if (!/^\d{1,14}\.\d{6}$/.test(baseTotal) || new MoneyDecimal(baseTotal).toDecimalPlaces(2).isZero()) {
    throw new Error("Sack cost is outside supported accounting precision");
  }
  return { baseTotal, debit, credit };
}

async function postReceiptJournal(
  { tx, companyId, operationId, meta, actor }: Intake,
  { currency, rateString }: ReturnType<typeof receiptAmount>,
  { debit, credit }: ReturnType<typeof journalAmounts>,
  pendingAccountId: number
) {
  const posting = await postBalancedVoucherTx(
    tx,
    {
      voucher: {
        companyId,
        locationId: meta.locationId,
        voucherNumber: `RETAIL-SACK-${operationId}`,
        voucherType: "Journal",
        voucherDate: meta.invoiceDate,
        totalAmount: debit.debitAmount,
        optional: false,
        currency,
        exchangeRate: rateString,
        sourceModule: "Retail",
        description: `Pending sack ${meta.sackReference}`,
      },
      entries: [
        { ledgerAccountId: pendingAccountId, ...debit, narration: "Unopened sack inventory" },
        { supplierId: meta.supplierId, ...credit, narration: "Supplier credit for unopened sack" },
      ],
      source: {
        sourceType: "retail-pending-sack",
        sourceId: String(operationId),
        idempotencyKey: `retail-pending-sack:${companyId}:${operationId}`,
      },
      actor: { userId: actor.userId, username: actor.username ?? null, reason: "Confirm pending sack intake" },
    },
    deps
  );
  if (posting.replayed) throw new Error("Unexpected accounting replay; reconcile sack");
  return posting.voucher.id;
}

async function confirmPayable(intake: Intake) {
  const { tx, companyId, operationId, meta, book, adopt } = intake;
  const amount = receiptAmount(meta);
  const { total } = amount;
  let voucherId: number | null = null;
  let pendingAccountId: number | null = null;
  let baseTotal = "0.000000";
  if ((book || adopt) && !total.gt(0)) throw Error("A zero-cost sack has no payable to book or adopt");
  if (total.gt(0)) {
    const amounts = journalAmounts(amount);
    baseTotal = amounts.baseTotal;
    pendingAccountId = await retailSystemAccountIdTx(tx, companyId, RETAIL_PENDING_SACK_ACCOUNT);
    if (adopt) {
      // No accounting write or period reopening: the original immutable journal remains authoritative.
      await assertOriginalSackReceiptAssetTx(
        tx,
        companyId,
        operationId,
        {
          voucherId: adopt,
          pendingAccountId,
          baseTotal,
          supplierId: meta.supplierId,
          locationId: meta.locationId,
          invoiceDate: meta.invoiceDate,
        },
        true
      );
      voucherId = adopt;
    } else {
      voucherId = await postReceiptJournal(intake, amount, amounts, pendingAccountId);
    }
  }
  return { ...amount, baseTotal, voucherId, pendingAccountId };
}

async function saveConfirmedReceipt(
  { tx, companyId, operationId, meta, row, mode, adopt, book, actor }: Intake,
  invoiceReference: string,
  { total, currency, rateString, baseTotal, voucherId, pendingAccountId }: Awaited<ReturnType<typeof confirmPayable>>
) {
  const contents = z
    .array(pendingSackLineSchema)
    .max(50000)
    .parse(row.metadata.contents ?? []);
  await validateSackContentMediaTx(tx, companyId, contents);
  await validateSackCatalogTx(tx, companyId, contents);
  const metadata = {
    ...row.metadata,
    receiptKind: meta.sourceType,
    status: book ? "awaiting_receipt" : "pending",
    accountingStatus: "posted",
    version: meta.version + 1,
    ...(book
      ? { bookedVersion: meta.version, bookedBy: actor.userId, bookedAt: new Date().toISOString() }
      : {
          confirmationMode: mode,
          confirmedVersion: meta.version,
          confirmedBy: actor.userId,
          confirmedAt: new Date().toISOString(),
          ...(adopt ? { adoptedPayableVoucherId: adopt } : {}),
        }),
    sackCode: `SACK-ID-${operationId}`,
    invoiceReference,
    totalCost: total.toFixed(6),
    currency,
    exchangeRate: rateString,
    baseTotal,
    voucherId,
    pendingAccountId,
    contents,
    contentsPreview: undefined,
  };
  await tx
    .update(retailStockOperations)
    .set({ operationType: book ? "sack_intake_draft" : "pending_sack", referenceId: invoiceReference, metadata })
    .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, operationId)));
  return { ...metadata, operationId, replayed: false };
}

export async function confirmSackIntake(
  companyId: number,
  operationId: number,
  actor: RetailJournalActor,
  raw: unknown
) {
  const input = confirmSackIntakeSchema.parse(raw);
  const book = "bookSourcePayable" in input;
  const adopt = "adoptPayableVoucherId" in input ? input.adoptPayableVoucherId : null;
  const mode = book ? "book" : adopt !== null ? "adopt" : "confirm";

  return db.transaction(async (tx) => {
    const request = { tx, companyId, operationId, actor, expectedVersion: input.expectedVersion, book, adopt, mode };
    const row = await lockIntake(request);
    if (isConfirmationReplay(row, request)) return replayConfirmation(request, row);
    const meta = readDraftMetadata(row, request);
    const intake = { ...request, row, meta };
    await verifyOriginalPayable(intake);
    const supplier = await lockReceiptParties(intake);
    const invoiceReference = await readInvoiceReference(intake, supplier);
    await assertReceiptUnclaimed(intake, invoiceReference);
    await assertReceiptDate(intake);
    const payable = await confirmPayable(intake);
    return saveConfirmedReceipt(intake, invoiceReference, payable);
  });
}
