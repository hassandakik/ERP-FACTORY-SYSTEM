/**
 * Cancel an unopened external supplier sack using an immutable reversal.
 * No submitted/linked Factory sack is handled by this function. Callers
 * must enforce company/location authorization and financial reversal rights.
 */
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { retailStockOperations } from "@shared/schema";
import { db } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { resultRows } from "../../lib/queryResult";
import { readVoucherAuditState } from "../../routes/helpers/voucherAuditTrail";
import { createDatabasePostingDependencies } from "../accounting/databasePostingDependencies";
import { postBalancedVoucherTx } from "../accounting/centralPostingEngine";
import { buildExactVoucherReversal } from "../accounting/voucherReversal";
import { ledgerExactMirrorLine } from "../accounting/voucherCorrectionLedgerMirror";
import { companyClosedThroughTx, liveReversalOfTx, lockVoucherTx } from "../accounting/voucherCorrectionHelpers";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { pendingSackStoredMetadata } from "./retailPendingSackService";
import type { RetailJournalActor } from "./retailLedgerPosting";

const deps = createDatabasePostingDependencies();
export const reversePendingSackSchema = z.strictObject({
  expectedVersion: z.number().int().nonnegative(),
  reason: z.string().trim().min(10).max(1000),
});

export async function reverseExternalPendingSack(
  companyId: number, sackId: number, raw: unknown, actor: RetailJournalActor
) {
  const input = reversePendingSackSchema.parse(raw);
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${20261024}, ${companyId})`);
    const [operation] = await tx.select().from(retailStockOperations).where(and(
      eq(retailStockOperations.companyId, companyId),
      eq(retailStockOperations.id, sackId),
      eq(retailStockOperations.operationType, "pending_sack")
    )).limit(1).for("update");
    if (!operation || operation.metadata.receiptKind !== "external") throw new Error("External pending sack not found");
    if (operation.metadata.status === "reversed" &&
        operation.metadata.reversedVersion === input.expectedVersion &&
        operation.metadata.reversalReason === input.reason) {
      return { operationId: sackId, replayed: true, ...operation.metadata };
    }
    const meta = pendingSackStoredMetadata.parse(operation.metadata);
    if (meta.version !== input.expectedVersion) throw new Error("Sack changed; reload before reversing");
    const today = await companyBusinessDate(companyId, tx);
    const closedThrough = await companyClosedThroughTx(tx, companyId);
    if (closedThrough && today <= closedThrough) throw new Error("Current accounting period is closed");
    let reversalVoucherId: number | null = null;
    if (meta.voucherId) {
      const voucher = await lockVoucherTx(tx, meta.voucherId, companyId);
      if (voucher.deletedAt || voucher.optional || voucher.reversalOfVoucherId ||
          voucher.sourceModule !== "Retail" || voucher.voucherNumber !== `RETAIL-SACK-${sackId}` ||
          await liveReversalOfTx(tx, companyId, voucher.id)) {
        throw new Error("Original supplier sack voucher is missing or already reversed");
      }
      // A supplier debit may represent payment, a credit note or other
      // settlement. Refuse rather than assume it was allocated elsewhere.
      const [settlement] = resultRows(await tx.execute(sql`
        SELECT 1 AS found FROM voucher_entries ve
        JOIN vouchers v ON v.id=ve.voucher_id
        WHERE v.company_id=${companyId} AND ve.supplier_id=${meta.supplierId}
          AND v.deleted_at IS NULL AND COALESCE(v.optional,FALSE)=FALSE
          AND COALESCE(ve.debit_amount,0)>0
          AND COALESCE(v.effective_date,v.voucher_date)>=${meta.invoiceDate}
        LIMIT 1
      `));
      if (settlement) throw new Error("Supplier settlement requires reconciliation before sack reversal");
      const state = await readVoucherAuditState(tx, voucher.id);
      const base = new MoneyDecimal(meta.baseTotal).toDecimalPlaces(2);
      const debit = state.entries.filter(line => line.ledgerAccountId === meta.pendingAccountId)
        .reduce((sum,line) => sum.plus(line.debitAmount ?? 0).minus(line.creditAmount ?? 0),new MoneyDecimal(0));
      const credit = state.entries.filter(line => line.supplierId === meta.supplierId)
        .reduce((sum,line) => sum.plus(line.creditAmount ?? 0).minus(line.debitAmount ?? 0),new MoneyDecimal(0));
      if (state.entries.length !== 2 || !meta.pendingAccountId || !debit.eq(base) || !credit.eq(base)) {
        throw new Error("Original pending asset and supplier credit no longer reconcile");
      }
      const reversed = buildExactVoucherReversal({
        companyId, originalVoucherId: voucher.id, original: { voucher, entries: state.entries },
        reversalVoucherNumber: `RETAIL-SACK-REV-${sackId}`, reversalDate: today,
        description: `Reverse unopened sack ${meta.sackReference}: ${input.reason}`,
      });
      const entries = reversed.entries.map(ledgerExactMirrorLine);
      const posted = await postBalancedVoucherTx(tx, {
        voucher: { ...reversed.voucher, reversalOfVoucherId: voucher.id, optional: false,
          totalAmount: entries.reduce((sum,line) => sum.plus(line.debitAmount ?? 0),new MoneyDecimal(0)).toFixed() },
        entries,
        source: { sourceType: "retail-sack-reversal", sourceId: String(sackId),
          idempotencyKey: `retail-sack-reversal:${companyId}:${sackId}` },
        actor: { userId: actor.userId, username: actor.username ?? null, reason: input.reason },
      }, deps);
      if (posted.replayed) throw new Error("Unexpected sack reversal replay");
      reversalVoucherId = posted.voucher.id;
    } else if (!new MoneyDecimal(meta.baseTotal).isZero()) {
      throw new Error("Pending sack payable evidence is missing");
    }
    const metadata = { ...operation.metadata, status: "reversed", reversedVersion: meta.version,
      version: meta.version + 1, reversedAt: new Date().toISOString(), reversedBy: actor.userId,
      reversalReason: input.reason, reversalVoucherId };
    await tx.update(retailStockOperations).set({ metadata }).where(and(
      eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, sackId)
    ));
    return { operationId: sackId, replayed: false, ...metadata };
  });
}
