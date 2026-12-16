import { retiredFactorySackExclusion } from "../retail-sack-custody/verifiedRetiredFactorySack";
/**
 * Phase 2: promote a durable intake to financially confirmed Pending.
 * All source checks, supplier posting and status update share one transaction.
 * The HTTP activation switch remains off until database regression approval.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { retailStockOperations } from "@shared/schema";
import { db, type DbTransaction } from "../../../db";
import { MoneyDecimal } from "../../../lib/money";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { companyClosedThroughTx } from "../../accounting/voucherCorrectionHelpers";
import { postBalancedVoucherTx } from "../../accounting/centralPostingEngine";
import { createDatabasePostingDependencies } from "../../accounting/database-posting-dependencies/databasePostingDependencies";
import {
  normalizeCurrencyCode,
  normalizeVoucherEntryAmounts,
  validateHistoricalRate,
} from "../../accounting/currencyAmounts";
import { ensureFirstRetailSupplierOpeningTx } from "../retail-sack-custody/ensureFirstRetailSupplierOpeningTx";
import { RETAIL_PENDING_SACK_ACCOUNT, pendingSackLineSchema } from "../retail-sack-custody/retailPendingSackService";
import { validateSackCatalogTx, validateSackContentMediaTx } from "../retail-sack-custody/validateSackContentsTx";
import { retailSystemAccountIdTx, type RetailJournalActor } from "../retail-sack-custody/retailLedgerPosting";
import { assertSackReferenceUnclaimedTx } from "../retail-sack-custody/retailSackReceiptReferenceGuard";
import { verifiedFactoryInvoiceReference } from "./verifiedFactoryInvoiceReference";
import { assertOriginalSackReceiptAssetTx } from "../retail-sack-custody/assertSackPendingAssetTx";
import {
  id,
  type IntakeMetadata,
  type SackIntakeForConfirmation,
  lockIntake,
  isConfirmationReplay,
  replayConfirmation,
  readDraftMetadata,
  verifyOriginalPayable,
  lockReceiptParties,
} from "./receiptConfirmationChecks";
export { type SackIntakeForConfirmation } from "./receiptConfirmationChecks";

const deps = createDatabasePostingDependencies();
const expectedVersion = z.number().int().nonnegative();
export const confirmSackIntakeSchema = z.union([
  z.strictObject({ expectedVersion, confirmNewPayable: z.literal(true) }),
  z.strictObject({ expectedVersion, bookSourcePayable: z.literal(true) }),
  z.strictObject({ expectedVersion, adoptPayableVoucherId: id, confirmExistingPayable: z.literal(true) }),
]);
export const sackConfirmationEnabled = () => process.env.RETAIL_SACK_CONFIRMATION_ENABLED === "true";

async function readInvoiceReference(
  intake: SackIntakeForConfirmation,
  supplier: Awaited<ReturnType<typeof lockReceiptParties>>
) {
  const { tx, companyId, meta } = intake;
  if (meta.sourceType === "factory") {
    return verifiedFactoryInvoiceReference(intake, supplier);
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

async function assertReceiptUnclaimed(
  { tx, companyId, meta, operationId }: SackIntakeForConfirmation,
  invoiceReference: string
) {
  const [duplicate] = await tx
    .select({ id: retailStockOperations.id })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        inArray(retailStockOperations.operationType, ["pending_sack", "supplier_purchase", "sack_intake_draft"]),
        sql`${retailStockOperations.id} <> ${operationId}`,
        sql`(${retailStockOperations.operationType} <> 'sack_intake_draft' OR (${retailStockOperations.metadata}->>'status' = 'draft' AND ${retailStockOperations.metadata}->>'invoiceBatchId' IS NOT NULL))`,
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
        AND (lower(trim(${retailStockOperations.referenceId}))=lower(${invoiceReference})
          OR (${retailStockOperations.operationType} = 'sack_intake_draft' AND lower(trim(${retailStockOperations.metadata}->>'invoiceReference'))=lower(${invoiceReference})))
        AND (${meta.sourceType === "external" && meta.invoiceBatchId ? meta.invoiceBatchId : ""} = ''
          OR ${retailStockOperations.operationType} = 'supplier_purchase'
          OR COALESCE(${retailStockOperations.metadata}->>'invoiceBatchId', '') <> ${meta.invoiceBatchId ?? ""})))`
      )
    )
    .limit(1);
  if (duplicate) throw new Error("Sack or invoice already received; reconcile the existing payable");
}

async function assertReceiptDate({ tx, companyId, meta, adopt, actor }: SackIntakeForConfirmation) {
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
  { tx, companyId, operationId, meta, actor }: SackIntakeForConfirmation,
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

async function confirmPayable(intake: SackIntakeForConfirmation) {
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
  { tx, companyId, operationId, meta, row, mode, adopt, book, actor }: SackIntakeForConfirmation,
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
  return db.transaction((tx) => confirmSackIntakeTx(tx, companyId, operationId, actor, input));
}

export async function confirmSackIntakeTx(
  tx: DbTransaction,
  companyId: number,
  operationId: number,
  actor: RetailJournalActor,
  input: z.infer<typeof confirmSackIntakeSchema>
) {
  const book = "bookSourcePayable" in input;
  const adopt = "adoptPayableVoucherId" in input ? input.adoptPayableVoucherId : null;
  const mode = book ? "book" : adopt !== null ? "adopt" : "confirm";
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
}
