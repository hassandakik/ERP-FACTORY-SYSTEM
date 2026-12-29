import { and, eq, sql } from "drizzle-orm";
import { intercompanyAuditEvents, vouchers, voucherEntries } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { defined } from "@shared/defined";
import { lockCompany } from "../../lib/companyLocks";
import { resultRows } from "../../lib/queryResult";
import { auditDigest } from "./cutoverAuditJson";
import { rejectEdit, withTradeScope, type EditIdentity, type Trade } from "./tradeSyncLoadTradeTx";
import {
  authorizePartialReturnReplay,
  collectPartialReturnReplayEvidence,
  type PreviewInput,
} from "./previewPartialReturnReceiptAmendment";
import { buildPartialReturnLedgerTransitionsTx } from "./partialReturnLedgerTransitions";
import { replayPeriodicPartialReturnStockTx } from "./partialReturnAmendmentStockTx";
import { assertAmendmentPairPermissionsTx } from "./receiptAmendmentPairPermissions";
import type { Diagnostic } from "./partialReturnReplayQualification";

type Input = PreviewInput & { reviewFingerprint: string; reason: string; confirmed: true };
type Transitions = Awaited<ReturnType<typeof buildPartialReturnLedgerTransitionsTx>>;
async function writeLedgerTx(tx: DbTransaction, transitions: Transitions, eventId: number) {
  await tx.execute(sql`SELECT set_config('app.ic_receipt_amendment_event_id',${String(eventId)},true)`);
  for (const row of transitions) {
    const { before, after } = row;
    const where = and(eq(vouchers.id, before.id), eq(vouchers.companyId, before.companyId));
    const changed = after.deletedAt
      ? await tx
          .update(vouchers)
          .set({
            deletedAt: after.deletedAt,
            deletedBy: after.deletedBy,
            voucherNumber: after.voucherNumber,
            originalVoucherNumber: after.originalVoucherNumber,
          })
          .where(where)
          .returning({ id: vouchers.id })
      : await tx
          .update(vouchers)
          .set({ totalAmount: after.totalAmount, updatedBy: after.updatedBy })
          .where(where)
          .returning({ id: vouchers.id });
    if (changed.length !== 1) rejectEdit("Historical amendment voucher changed");
    if (after.deletedAt) continue;
    for (const entry of row.entries) {
      const a = entry.after;
      const updated = await tx
        .update(voucherEntries)
        .set({
          debitAmount: a.debitAmount,
          creditAmount: a.creditAmount,
          baseDebitAmount: a.baseDebitAmount,
          baseCreditAmount: a.baseCreditAmount,
          transactionDebitAmount: a.transactionDebitAmount,
          transactionCreditAmount: a.transactionCreditAmount,
        })
        .where(
          and(
            eq(voucherEntries.id, a.id),
            eq(voucherEntries.companyId, before.companyId),
            eq(voucherEntries.voucherId, before.id)
          )
        )
        .returning({ id: voucherEntries.id });
      if (updated.length !== 1) rejectEdit("Historical amendment entry changed");
    }
  }
  await tx.execute(sql`SELECT set_config('app.ic_receipt_amendment_event_id','',true)`);
}
async function verifyOpenDates(tx: DbTransaction, diagnostic: Diagnostic) {
  for (const companyId of [...diagnostic.companyIds].sort((a, b) => a - b)) {
    await lockCompany(tx, "closedPeriod", companyId);
    const dates = new Set([
      diagnostic.originalPostingDate,
      diagnostic.partial.postingDate,
      ...diagnostic.financial.ledger.filter((row) => row.companyId === companyId).map((row) => row.voucherDate),
    ]);
    for (const day of dates)
      await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${companyId},${day}::date)`);
  }
}
async function applyTx(tx: DbTransaction, input: Input, actor: EditIdentity, trade: Trade) {
  await lockCompany(tx, "linkedTrade", trade.sourceCompanyId);
  await assertAmendmentPairPermissionsTx(tx, actor, trade);
  const evidence = await collectPartialReturnReplayEvidence(tx, input, actor, trade, true);
  const fingerprint = auditDigest(evidence);
  if (fingerprint !== input.reviewFingerprint) rejectEdit("Historical amendment evidence has changed");
  const diagnostic: Diagnostic = {
    ...evidence,
    status: "evidence-only",
    applyAvailable: false,
    reviewFingerprint: fingerprint,
  };
  await verifyOpenDates(tx, diagnostic);
  const key = "ic-receipt-amendment:" + diagnostic.partial.revisionId;
  if (
    (
      await tx
        .select({ id: intercompanyAuditEvents.id })
        .from(intercompanyAuditEvents)
        .where(eq(intercompanyAuditEvents.eventKey, key))
    ).length
  )
    rejectEdit("Historical amendment already completed");
  const transitions = await buildPartialReturnLedgerTransitionsTx(tx, diagnostic, actor.actorUserId, new Date());
  const locationId = defined(diagnostic.stock[0]?.image.locationId, "receipt location");
  const stockResult = await replayPeriodicPartialReturnStockTx(tx, {
    diagnostic,
    amendmentId: diagnostic.partial.revisionId,
    actorUserId: actor.actorUserId,
    companyId: trade.destinationCompanyId,
    locationId,
  });
  const transactionId = defined(
    resultRows<{ txid: string }>(await tx.execute(sql`SELECT txid_current()::text AS txid`))[0]?.txid,
    "transaction ID"
  );
  await tx.execute(sql`SET CONSTRAINTS ic_receipt_amendment_commit DEFERRED`);
  const [event] = await tx
    .insert(intercompanyAuditEvents)
    .values({
      eventKey: key,
      relationshipId: trade.relationshipId,
      sourceCompanyId: trade.sourceCompanyId,
      actorUserId: actor.actorUserId,
      eventType: "intercompany-receipt-historical-amendment",
      sourceReference: String(trade.physicalContainerId),
      payload: {
        transactionId,
        tradeId: trade.id,
        tradeVersion: diagnostic.tradeVersion,
        receiptId: diagnostic.receiptId,
        partialRevisionId: diagnostic.partial.revisionId,
        reviewFingerprint: fingerprint,
        amendedTotal: diagnostic.plan.landedAfter,
        reason: input.reason,
        diagnostic,
        ledgerTransitions: transitions,
        stockResult,
      },
    })
    .returning({ id: intercompanyAuditEvents.id });
  await writeLedgerTx(tx, transitions, event.id);
  await tx.execute(sql`SET CONSTRAINTS ic_receipt_amendment_commit IMMEDIATE`);
  return {
    eventId: event.id,
    tradeId: trade.id,
    receiptId: diagnostic.receiptId,
    stock: stockResult.proof,
    originalVouchers: transitions.filter((row) => !row.after.deletedAt).map((row) => row.after.id),
    supersededVouchers: transitions.filter((row) => row.after.deletedAt).map((row) => row.after.id),
  };
}
/** Internal, intentionally unregistered. Only available to the audited
 * release after UI/read-model integration and full PostgreSQL certification. */
export async function applyPartialReturnReceiptAmendment(input: Input, actor: EditIdentity) {
  if (input.confirmed !== true || !/^[a-f0-9]{64}$/.test(input.reviewFingerprint) || input.reason.trim().length < 15)
    rejectEdit("Historical amendment needs exact reviewed evidence and explicit confirmation");
  const trade = await authorizePartialReturnReplay(input, actor);
  return withTradeScope(actor, [trade.sourceCompanyId, trade.destinationCompanyId], () =>
    db.transaction((tx) => applyTx(tx, input, actor, trade), { isolationLevel: "serializable" })
  );
}
