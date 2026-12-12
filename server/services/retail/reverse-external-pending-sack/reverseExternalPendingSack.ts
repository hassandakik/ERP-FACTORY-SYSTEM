/**
 * Cancel an external supplier sack using immutable reversals. Submitted
 * sacks can be cancelled while all pieces are on hand, with explicit
 * stock-removal confirmation. Factory-linked or settled receipts are refused.
 * Callers must enforce company/location authorization and reversal rights.
 */
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { companies, locations, retailStockOperations, voucherEntries } from "@shared/schema";
import { db, type DbTransaction } from "../../../db";
import { MoneyDecimal } from "../../../lib/money";
import { resultRows } from "../../../lib/queryResult";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { lockSackReceiptNamespaceTx } from "../retail-sack-custody/retailSackReceiptReferenceGuard";
import { assertSackPendingAssetTx } from "../retail-sack-custody/assertSackPendingAssetTx";
import { removeSubmittedSackStockTx } from "./removeSubmittedSackStockTx";
import { createDatabasePostingDependencies } from "../../accounting/database-posting-dependencies/databasePostingDependencies";
import { postBalancedVoucherTx } from "../../accounting/centralPostingEngine";
import { buildExactVoucherReversal } from "../../accounting/voucherReversal";
import { ledgerExactMirrorLine } from "../../accounting/voucher/voucherCorrectionLedgerMirror";
import { companyClosedThroughTx, liveReversalOfTx, lockVoucherTx } from "../../accounting/voucherCorrectionHelpers";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { pendingSackStoredMetadata } from "../retail-sack-custody/retailPendingSackService";
import type { RetailJournalActor } from "../retail-sack-custody/retailLedgerPosting";

const deps = createDatabasePostingDependencies();
export const reversePendingSackSchema = z.strictObject({
  expectedVersion: z.number().int().nonnegative(),
  reason: z.string().trim().min(10).max(1000),
  confirmSupplierCredit: z.literal(true),
  confirmStockRemoval: z.literal(true).optional(),
});

export const sackReversalEnabled = () => process.env.RETAIL_SACK_REVERSAL_ENABLED === "true";

type FactoryCorrection = { factoryCompanyId: number; reservationId: number; allowedDebitVoucherIds: readonly number[] };
type ReversalActor = { actor: RetailJournalActor; verifiedFactory?: FactoryCorrection };
type Reversal = ReversalActor & {
  tx: DbTransaction;
  companyId: number;
  sackId: number;
  input: z.infer<typeof reversePendingSackSchema>;
};
type Operation = typeof retailStockOperations.$inferSelect;
type ReversalReceipt = Reversal & { operation: Operation; meta: z.infer<typeof pendingSackStoredMetadata> };
/** The receipt, range removal, distribution correction and original submission
 * mirror all commit or roll back together. */
export async function reverseSubmittedSackTx(
  tx: DbTransaction,
  companyId: number,
  sackId: number,
  raw: unknown,
  { today, actor, reason }: { today: string; actor: RetailJournalActor; reason: string }
) {
  const stock = await removeSubmittedSackStockTx(tx, companyId, sackId, raw, { today, actor, reason });
  const evidence = z.object({ reclassificationVoucherId: z.number().int().positive().nullable() }).parse(raw);
  let submissionReversalVoucherId: number | null = null;
  if (evidence.reclassificationVoucherId !== null) {
    const voucher = await lockVoucherTx(tx, evidence.reclassificationVoucherId, companyId);
    const entries = await tx
      .select()
      .from(voucherEntries)
      .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, voucher.id)))
      .for("update");
    const reversed = buildExactVoucherReversal({
      companyId,
      originalVoucherId: voucher.id,
      original: { voucher, entries },
      reversalVoucherNumber: `RETAIL-SACK-SUBREV-${sackId}`,
      reversalDate: today,
      description: `Reverse submitted sack #${sackId}: ${reason}`,
    });
    const posted = await postBalancedVoucherTx(
      tx,
      {
        voucher: { ...reversed.voucher, reversalOfVoucherId: voucher.id, optional: false },
        entries: reversed.entries.map(ledgerExactMirrorLine),
        source: {
          sourceType: "retail-sack-submission-reversal",
          sourceId: String(sackId),
          idempotencyKey: `retail-sack-submission-reversal:${companyId}:${sackId}`,
        },
        actor: { userId: actor.userId, username: actor.username ?? null, reason },
      },
      deps
    );
    if (posted.replayed) throw Error("Unexpected submission reversal replay");
    submissionReversalVoucherId = posted.voucher.id;
  }
  return { submissionReversalVoucherId, ...stock };
}

export async function reverseExternalPendingSack(
  companyId: number,
  sackId: number,
  raw: unknown,
  actor: RetailJournalActor
) {
  return db.transaction((tx) => reverseSackReceiptTx(tx, companyId, sackId, raw, { actor }));
}
async function assertReversalCompany({ tx, companyId }: Reversal) {
  await assertTransactionCompanyScope(tx, companyId);
  await lockSackReceiptNamespaceTx(tx, companyId);
  const [company] = await tx
    .select({ id: companies.id })
    .from(companies)
    .where(
      and(
        eq(companies.id, companyId),
        eq(companies.companyType, "retail"),
        eq(companies.active, true),
        eq(companies.baseCurrency, "USD")
      )
    )
    .limit(1);
  if (!company) throw Error("Active USD Retail company required");
}

async function lockReversalOperation({ tx, companyId, sackId, verifiedFactory }: Reversal) {
  const [operation] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.id, sackId),
        verifiedFactory
          ? sql`${retailStockOperations.operationType} in ('pending_sack','sack_intake_draft')`
          : eq(retailStockOperations.operationType, "pending_sack")
      )
    )
    .limit(1)
    .for("update");

  if (!operation) throw Error("Receipt not found for this reversal");
  const bookedDraft = isBookedFactoryDraft(operation, verifiedFactory);
  if (!bookedDraft && operation.metadata.receiptKind !== (verifiedFactory ? "factory" : "external"))
    throw Error("Receipt not found for this reversal");
  if (
    verifiedFactory &&
    (operation.metadata.reservationId !== verifiedFactory.reservationId ||
      operation.metadata.factoryCompanyId !== verifiedFactory.factoryCompanyId)
  )
    throw Error("Factory receipt does not match verified trip evidence");
  return { operation, bookedDraft };
}

function isBookedFactoryDraft(operation: Operation, verifiedFactory: FactoryCorrection | undefined) {
  return (
    !!verifiedFactory &&
    operation.operationType === "sack_intake_draft" &&
    operation.metadata.sourceType === "factory" &&
    (operation.metadata.status === "awaiting_receipt" || operation.metadata.status === "reversed")
  );
}

async function readReversalMetadata(
  { tx, companyId, sackId, input }: Reversal,
  operation: Operation,
  bookedDraft: boolean
) {
  const submitted = operation.metadata.status === "submitted";
  if (submitted && input.confirmStockRemoval !== true) throw Error("Confirm removal of all submitted sack stock");
  if (bookedDraft && operation.metadata.accountingStatus !== "posted")
    throw Error("Draft has no booked Factory liability");
  const meta = pendingSackStoredMetadata.parse(
    submitted || bookedDraft ? { ...operation.metadata, status: "pending" } : operation.metadata
  );
  if (meta.version !== input.expectedVersion) throw new Error("Sack changed; reload before reversing");
  if (!submitted) await assertSackPendingAssetTx(tx, companyId, sackId, meta);
  return { submitted, meta };
}

async function assertReversalParties({ tx, companyId, meta, verifiedFactory, operation }: ReversalReceipt) {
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
  if (!supplier || !location) throw Error("Original supplier and location must be active");
  if (meta.voucherId && !new MoneyDecimal(supplier.openingBalance ?? "0").isZero())
    throw Error("Supplier opening balance requires reconciliation before sack reversal");
  if (!verifiedFactory && operation.metadata.reservationId !== undefined && operation.metadata.reservationId !== null)
    throw Error("Factory-linked receipts require coordinated reversal");
}

async function reversalDate({ tx, companyId, meta }: ReversalReceipt) {
  const today = await companyBusinessDate(companyId, tx);
  const closedThrough = await companyClosedThroughTx(tx, companyId);
  if (closedThrough && today <= closedThrough) throw new Error("Current accounting period is closed");
  if (today < meta.invoiceDate) throw Error("Reversal cannot precede the original receipt");
  return today;
}

async function verifySupplierSettlement({ tx, companyId, meta, verifiedFactory }: ReversalReceipt) {
  if (meta.voucherId) {
    const allowed = verifiedFactory?.allowedDebitVoucherIds ?? [];
    if (allowed.some((id) => !Number.isSafeInteger(id) || id < 1)) throw Error("Invalid settlement voucher identity");
    const excluded = allowed.length
      ? sql`AND v.id NOT IN (${sql.join(
          allowed.map((id) => sql`${id}`),
          sql`, `
        )})`
      : sql``;
    const [settlement] = resultRows(
      await tx.execute(sql`
        SELECT 1 AS found FROM voucher_entries ve JOIN vouchers v ON v.id=ve.voucher_id
        WHERE v.company_id=${companyId} AND ve.company_id=${companyId} AND ve.supplier_id=${meta.supplierId}
          AND v.deleted_at IS NULL AND COALESCE(v.optional,FALSE)=FALSE AND COALESCE(ve.debit_amount,0)>0 ${excluded} LIMIT 1
      `)
    );
    if (settlement) throw Error("Supplier settlement requires reconciliation before sack reversal");
  }
}

async function readOriginalJournal({ tx, companyId, sackId }: ReversalReceipt, voucherId: number) {
  const voucher = await lockVoucherTx(tx, voucherId, companyId);
  if (
    voucher.deletedAt ||
    voucher.optional ||
    voucher.reversalOfVoucherId ||
    voucher.sourceModule !== "Retail" ||
    voucher.voucherNumber !== `RETAIL-SACK-${sackId}` ||
    (await liveReversalOfTx(tx, companyId, voucher.id))
  ) {
    throw new Error("Original supplier sack voucher is missing or already reversed");
  }
  const entriesBefore = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, voucher.id)))
    .for("update");
  return { voucher, entries: entriesBefore };
}

function checkJournalBalances(meta: ReversalReceipt["meta"], state: Awaited<ReturnType<typeof readOriginalJournal>>) {
  const base = new MoneyDecimal(meta.baseTotal).toDecimalPlaces(2);
  const debit = state.entries
    .filter((line) => line.ledgerAccountId === meta.pendingAccountId)
    .reduce((sum, line) => sum.plus(line.debitAmount ?? 0).minus(line.creditAmount ?? 0), new MoneyDecimal(0));
  const credit = state.entries
    .filter((line) => line.supplierId === meta.supplierId)
    .reduce((sum, line) => sum.plus(line.creditAmount ?? 0).minus(line.debitAmount ?? 0), new MoneyDecimal(0));
  if (state.entries.length !== 2 || !meta.pendingAccountId || !debit.eq(base) || !credit.eq(base)) {
    throw new Error("Original pending asset and supplier credit no longer reconcile");
  }
  return base;
}

async function postOriginalReversal(receipt: ReversalReceipt, today: string) {
  const { tx, companyId, sackId, meta, actor, input } = receipt;
  if (!meta.voucherId) {
    if (!new MoneyDecimal(meta.baseTotal).isZero()) throw new Error("Pending sack payable evidence is missing");
    return null;
  }
  const state = await readOriginalJournal(receipt, meta.voucherId),
    { voucher } = state;
  const base = checkJournalBalances(meta, state);
  const reversed = buildExactVoucherReversal({
    companyId,
    originalVoucherId: voucher.id,
    original: { voucher, entries: state.entries },
    reversalVoucherNumber: `RETAIL-SACK-REV-${sackId}`,
    reversalDate: today,
    description: `Reverse supplier sack ${meta.sackReference}: ${input.reason}`,
  });
  const entries = reversed.entries.map(ledgerExactMirrorLine);
  const posted = await postBalancedVoucherTx(
    tx,
    {
      voucher: {
        ...reversed.voucher,
        reversalOfVoucherId: voucher.id,
        optional: false,
        totalAmount: base.toFixed(2),
      },
      entries,
      source: {
        sourceType: "retail-sack-reversal",
        sourceId: String(sackId),
        idempotencyKey: `retail-sack-reversal:${companyId}:${sackId}`,
      },
      actor: { userId: actor.userId, username: actor.username ?? null, reason: input.reason },
    },
    deps
  );
  if (posted.replayed) throw new Error("Unexpected sack reversal replay");
  return posted.voucher.id;
}

/** Optional Factory evidence is supplied only by the authorized whole-trip
 * reversal inside its transaction, never from a standalone HTTP payload. */
export async function reverseSackReceiptTx(
  tx: DbTransaction,
  companyId: number,
  sackId: number,
  raw: unknown,
  { actor, verifiedFactory }: ReversalActor
) {
  const input = reversePendingSackSchema.parse(raw);

  const reversal = { tx, companyId, sackId, input, actor, verifiedFactory };
  await assertReversalCompany(reversal);
  const { operation, bookedDraft } = await lockReversalOperation(reversal);
  if (
    operation.metadata.status === "reversed" &&
    operation.metadata.reversedVersion === input.expectedVersion &&
    operation.metadata.reversalReason === input.reason &&
    (operation.metadata.reversedFromStatus !== "submitted" || input.confirmStockRemoval === true)
  ) {
    return { operationId: sackId, replayed: true, ...operation.metadata };
  }

  const { meta, submitted } = await readReversalMetadata(reversal, operation, bookedDraft);
  const receipt = { ...reversal, meta, operation };
  await assertReversalParties(receipt);
  const today = await reversalDate(receipt);
  await verifySupplierSettlement(receipt);
  const submissionReversal = submitted
    ? await reverseSubmittedSackTx(tx, companyId, sackId, operation.metadata, { today, actor, reason: input.reason })
    : null;
  const reversalVoucherId = await postOriginalReversal(receipt, today);
  const metadata = {
    ...operation.metadata,
    ...submissionReversal,
    status: "reversed",
    reversedFromStatus: submitted ? "submitted" : bookedDraft ? "awaiting_receipt" : "pending",
    reversedVersion: meta.version,
    version: meta.version + 1,
    accountingStatus: "reversed",
    reversalDate: today,
    reversedAt: new Date().toISOString(),
    reversedBy: actor.userId,
    reversalReason: input.reason,
    reversalVoucherId,
  };
  await tx
    .update(retailStockOperations)
    .set({ metadata })
    .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, sackId)));
  return { operationId: sackId, replayed: false, ...metadata };
}
