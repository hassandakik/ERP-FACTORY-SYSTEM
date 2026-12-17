// Extracted from ./reverseExternalPendingSack.ts
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { retailStockOperations, voucherEntries } from "@shared/schema";
import { type DbTransaction } from "../../../db";
import { removeSubmittedSackStockTx } from "./removeSubmittedSackStockTx";
import { createDatabasePostingDependencies } from "../../accounting/database-posting-dependencies/databasePostingDependencies";
import { postBalancedVoucherTx } from "../../accounting/centralPostingEngine";
import { buildExactVoucherReversal } from "../../accounting/voucherReversal";
import { ledgerExactMirrorLine } from "../../accounting/voucher/voucherCorrectionLedgerMirror";
import { lockVoucherTx } from "../../accounting/voucherCorrectionHelpers";
import { pendingSackStoredMetadata } from "../retail-sack-custody/retailPendingSackService";
import type { RetailJournalActor } from "../retail-sack-custody/retailLedgerPosting";

export const deps = createDatabasePostingDependencies();
export const reversePendingSackSchema = z.strictObject({
  expectedVersion: z.number().int().nonnegative(),
  reason: z.string().trim().min(10).max(1000),
  confirmSupplierCredit: z.literal(true),
  confirmStockRemoval: z.literal(true).optional(),
});

export const sackReversalEnabled = () => process.env.RETAIL_SACK_REVERSAL_ENABLED === "true";

export type FactoryCorrection = {
  factoryCompanyId: number;
  reservationId: number;
  allowedDebitVoucherIds: readonly number[];
};
export type ReversalActor = { actor: RetailJournalActor; verifiedFactory?: FactoryCorrection };
export type Reversal = ReversalActor & {
  tx: DbTransaction;
  companyId: number;
  sackId: number;
  input: z.infer<typeof reversePendingSackSchema>;
};
export type Operation = typeof retailStockOperations.$inferSelect;
export type ReversalReceipt = Reversal & { operation: Operation; meta: z.infer<typeof pendingSackStoredMetadata> };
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
