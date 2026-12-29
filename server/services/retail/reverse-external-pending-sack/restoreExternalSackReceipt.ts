import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { defined } from "@shared/defined";
import { accountingPostingRequests, companies, locations, retailStockOperations, voucherEntries } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db, type DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { writeAuditEvent } from "../../audit";
import {
  companyClosedThroughTx,
  dateOnly,
  liveReversalOfTx,
  lockVoucherTx,
} from "../../accounting/voucherCorrectionHelpers";
import { retireVouchersTx } from "../../accounting/voucher-retirement/voucherRetirement";
import { swapAmounts } from "../../accounting/swapAmounts";
import { ledgerExactMirrorLine } from "../../accounting/voucher/voucherCorrectionLedgerMirror";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { assertSackPendingAssetTx } from "../retail-sack-custody/assertSackPendingAssetTx";
import { pendingSackStoredMetadata } from "../retail-sack-custody/pendingSackStoredMetadata";
import { lockSackReceiptNamespaceTx } from "../retail-sack-custody/retailSackReceiptReferenceGuard";
import { matchesSackPosting, type SackVoucherEntry } from "../retail-sack-custody/sackJournalEvidence";
import type { RetailJournalActor } from "../retail-sack-custody/retailLedgerPosting";
import { verifySupplierSettlement } from "./supplierSettlementEvidence";

export const restorePendingSackSchema = z.strictObject({
  action: z.literal("restore"),
  expectedVersion: z.number().int().nonnegative(),
  reason: z.string().trim().min(10).max(1000),
  confirmSupplierCredit: z.literal(true),
});
type RestoreInput = z.infer<typeof restorePendingSackSchema>;
type Receipt = z.infer<typeof pendingSackStoredMetadata>;
type Scope = { tx: DbTransaction; companyId: number; sackId: number };

async function lockOperation({ tx, companyId, sackId }: Scope) {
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
    );
  if (!company) throw Error("Active USD Retail company required");
  const [operation] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.id, sackId),
        eq(retailStockOperations.operationType, "pending_sack")
      )
    )
    .for("update");
  if (
    !operation ||
    operation.metadata.receiptKind !== "external" ||
    operation.metadata.sourceType !== "external" ||
    operation.metadata.reservationId != null
  ) {
    throw Error("Only an original external sack receipt can be restored");
  }
  return operation;
}

function readReceipt(metadata: Record<string, unknown>, input: RestoreInput) {
  if (
    metadata.status !== "reversed" ||
    metadata.accountingStatus !== "reversed" ||
    metadata.reversedFromStatus !== "pending"
  )
    throw Error("Only a reversed unopened external receipt can be restored");
  const meta = pendingSackStoredMetadata.parse({ ...metadata, status: "pending" });
  if (meta.version !== input.expectedVersion) throw Error("Sack changed; reload before restoring");
  if (meta.contents.length !== 0 || !meta.voucherId || !meta.pendingAccountId || toMoney(meta.baseTotal).lte(0))
    throw Error("Restoration requires an empty, positively valued original receipt");
  return meta;
}

async function verifyParties({ tx, companyId }: Scope, meta: Receipt) {
  const [supplier] = await tx
    .select({ id: companyScopedSuppliers.id, opening: companyScopedSuppliers.openingBalance })
    .from(companyScopedSuppliers)
    .where(
      and(
        eq(companyScopedSuppliers.companyId, companyId),
        eq(companyScopedSuppliers.id, meta.supplierId),
        eq(companyScopedSuppliers.active, true),
        isNull(companyScopedSuppliers.deletedAt)
      )
    )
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
    );
  if (!supplier || !location || !toMoney(supplier.opening).isZero())
    throw Error("Original active supplier and location require reconciliation");
  await verifySupplierSettlement({ tx, companyId, meta });
}

const identityFields = [
  "ledgerAccountId",
  "supplierId",
  "bankAccountId",
  "employeeId",
  "customerId",
  "fixedAssetId",
  "factorySupplierId",
  "transactionCurrency",
  "rateConvention",
] as const;
const amountFields = [
  "debitAmount",
  "creditAmount",
  "transactionDebitAmount",
  "transactionCreditAmount",
  "baseDebitAmount",
  "baseCreditAmount",
  "historicalExchangeRate",
] as const;
function matchesMirror(original: SackVoucherEntry, actual: SackVoucherEntry) {
  const expected = ledgerExactMirrorLine(swapAmounts(original));
  return (
    identityFields.every((key) => (expected[key] ?? null) === (actual[key] ?? null)) &&
    amountFields.every((key) => {
      const expectedValue = expected[key];
      const actualValue = actual[key];
      return expectedValue == null || actualValue == null
        ? expectedValue == null && actualValue == null
        : toMoney(expectedValue).eq(actualValue);
    })
  );
}

async function readJournal({ tx, companyId }: Scope, id: number) {
  const voucher = await lockVoucherTx(tx, id, companyId);
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, id)))
    .for("update");
  const [marker] = await tx
    .select()
    .from(accountingPostingRequests)
    .where(and(eq(accountingPostingRequests.companyId, companyId), eq(accountingPostingRequests.voucherId, id)))
    .for("update");
  return { voucher, entries, marker };
}

async function verifyReversal(scope: Scope, meta: Receipt, reversalId: number) {
  const { tx, companyId } = scope;
  const original = await readJournal(scope, defined(meta.voucherId, "original receipt voucher"));
  const reversal = await readJournal(scope, reversalId);
  const { voucher: rev } = reversal;
  const live = await liveReversalOfTx(tx, companyId, original.voucher.id);
  const closed = await companyClosedThroughTx(tx, companyId);
  const reversalDate = dateOnly(rev.voucherDate);
  if (!reversalDate || (closed && reversalDate <= closed))
    throw Error("Cannot restore a reversal in a closed accounting period");
  assertJournalIdentity(original, reversal, scope, meta, live);
  if (!isExactMirror(original.entries, reversal.entries))
    throw Error("Original sack reversal evidence does not reconcile");
}

type Journal = Awaited<ReturnType<typeof readJournal>>;
function assertJournalIdentity(original: Journal, reversal: Journal, scope: Scope, meta: Receipt, live: number | null) {
  const rev = reversal.voucher;
  const prior = original.voucher;
  if (!isLiveReversal(prior, rev, live)) throw Error("Original sack reversal evidence does not reconcile");
  if (
    !matchesReversalHeader(rev, prior, scope.sackId, meta.locationId) ||
    !matchesSackPosting(reversal.marker, "retail-sack-reversal", scope.sackId, rev.id) ||
    reversal.marker?.idempotencyKey !== `retail-sack-reversal:${scope.companyId}:${scope.sackId}`
  )
    throw Error("Original sack reversal evidence does not reconcile");
}
function isLiveReversal(prior: Journal["voucher"], rev: Journal["voucher"], live: number | null) {
  return (
    journalActive(prior) &&
    journalActive(rev) &&
    !prior.reversalOfVoucherId &&
    rev.reversalOfVoucherId === prior.id &&
    live === rev.id
  );
}
function journalActive(voucher: Journal["voucher"]) {
  return !voucher.deletedAt && !voucher.optional && voucher.postedByEngine;
}
function matchesReversalHeader(rev: Journal["voucher"], prior: Journal["voucher"], sackId: number, locationId: number) {
  return (
    rev.sourceModule === "Retail" &&
    rev.voucherType === prior.voucherType &&
    rev.voucherNumber === `RETAIL-SACK-REV-${sackId}` &&
    rev.locationId === locationId &&
    rev.currency === prior.currency &&
    toMoney(rev.exchangeRate).eq(toMoney(prior.exchangeRate)) &&
    toMoney(rev.totalAmount).eq(toMoney(prior.totalAmount))
  );
}
function isExactMirror(original: SackVoucherEntry[], reversal: SackVoucherEntry[]) {
  return (
    original.length === 2 &&
    reversal.length === 2 &&
    original.every((entry) => reversal.filter((line) => matchesMirror(entry, line)).length === 1)
  );
}

/** Correct a reversed, never-opened external receipt in an open period. The
 * original payable stays intact; only its exact cancellation is retired by the
 * audited source retirement service. This releases the reversal posting key so
 * the receipt can later be cancelled normally again. */
export async function restoreExternalSackReceipt(
  companyId: number,
  sackId: number,
  raw: unknown,
  actor: RetailJournalActor
) {
  const input = restorePendingSackSchema.parse(raw);
  return db.transaction(async (tx) => {
    const scope = { tx, companyId, sackId };
    const operation = await lockOperation(scope);
    const before = operation.metadata;
    if (
      before.status === "pending" &&
      before.restoredVersion === input.expectedVersion &&
      before.restorationReason === input.reason
    )
      return { ...before, operationId: sackId, replayed: true };
    const meta = readReceipt(before, input);
    const reversalId = z.number().int().positive().parse(before.reversalVoucherId);
    await verifyParties(scope, meta);
    await verifyReversal(scope, meta, reversalId);
    const retired = await retireVouchersTx(tx, {
      companyId,
      voucherIds: [reversalId],
      reason: "retail-external-sack-restoration",
      actor: { userId: actor.userId, username: actor.username ?? actor.userId },
      metadata: { sackId, originalVoucherId: meta.voucherId, reason: input.reason },
    });
    if (retired.length !== 1 || retired[0].alreadyDeleted) throw Error("Sack reversal was not retired");
    await assertSackPendingAssetTx(tx, companyId, sackId, meta);
    const metadata = {
      ...before,
      status: "pending",
      accountingStatus: "posted",
      version: meta.version + 1,
      restoredVersion: meta.version,
      restoredAt: new Date().toISOString(),
      restoredBy: actor.userId,
      restorationReason: input.reason,
      restoredReversalVoucherId: reversalId,
    };
    await tx
      .update(retailStockOperations)
      .set({ metadata })
      .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, sackId)));
    await writeAuditEvent(
      {
        userId: actor.userId,
        username: actor.username ?? actor.userId,
        companyId,
        action: "update",
        tableName: "retail_stock_operations",
        recordId: sackId,
        recordIdentifier: meta.sackReference,
        changes: {
          status: { old: "reversed", new: "pending" },
          reversalVoucherId: { old: reversalId },
          reason: { new: input.reason },
        },
      },
      tx
    );
    return { ...metadata, operationId: sackId, replayed: false };
  });
}
