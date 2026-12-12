import { and, eq, isNull } from "drizzle-orm";
import { accountingPostingRequests, ledgerAccounts, voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { MoneyDecimal } from "../../../lib/money";
import { lockVoucherTx, liveReversalOfTx } from "../../accounting/voucherCorrectionHelpers";
import { z } from "zod";
import { assertOriginalSackReceiptAssetTx } from "./assertSackPendingAssetTx";
import {
  matchesSackPosting,
  matchesPostedSackJournal,
  hasOtherParty,
  type SackVoucherEntry,
} from "./sackJournalEvidence";
import type Decimal from "decimal.js";

const submissionEvidence = z.object({
  receivingAccountId: z.number().int().positive(),
  reclassificationVoucherId: z.number().int().positive().nullable(),
  pendingAccountId: z.number().int().positive().nullable(),
  locationId: z.number().int().positive(),
  supplierId: z.number().int().positive(),
  voucherId: z.number().int().positive().nullable(),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  baseTotal: z.string().regex(/^\d{1,14}(?:\.\d{1,6})?$/),
  submittedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
type Evidence = z.infer<typeof submissionEvidence>;
async function verifyReceivingAccount(
  tx: DbTransaction,
  companyId: number,
  meta: Evidence,
  receivingAccountId: number
) {
  if (meta.receivingAccountId !== receivingAccountId)
    throw Error("Receiving inventory account changed since submission; reconcile before offloading");
  const [asset] = await tx
    .select({ id: ledgerAccounts.id, code: ledgerAccounts.code })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.id, receivingAccountId),
        eq(ledgerAccounts.active, true),
        eq(ledgerAccounts.accountType, "Asset"),
        isNull(ledgerAccounts.deletedAt)
      )
    )
    .limit(1);
  if (!asset || asset.code === "RETAIL-PENDING-SACK" || receivingAccountId === meta.pendingAccountId)
    throw Error("Receiving inventory account is not an active non-pending company asset");
}

async function readReclassification(
  tx: DbTransaction,
  companyId: number,
  sackId: number,
  meta: Evidence,
  total: Decimal
) {
  const [marker] = await tx
    .select()
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, companyId),
        eq(accountingPostingRequests.idempotencyKey, `retail-sack-submission:${sackId}`)
      )
    )
    .limit(1);
  if (total.isZero()) {
    if (marker || meta.reclassificationVoucherId !== null)
      throw Error("Zero-cost sack has unexpected reclassification evidence");
    return null;
  }
  if (
    !matchesSackPosting(marker, "retail-sack-submission", sackId, meta.reclassificationVoucherId) ||
    !meta.reclassificationVoucherId ||
    !meta.pendingAccountId ||
    meta.pendingAccountId === meta.receivingAccountId
  )
    throw Error("Sack submission posting identity is missing");
  return meta.reclassificationVoucherId;
}

function matchesSubmissionEntries(entries: SackVoucherEntry[], meta: Evidence, total: Decimal) {
  const amount = (v: string | null) => new MoneyDecimal(v ?? "0");
  const debit = entries.find((e) => e.ledgerAccountId === meta.receivingAccountId);
  const credit = entries.find((e) => e.ledgerAccountId === meta.pendingAccountId);

  if (entries.length !== 2 || entries.some((e) => e.supplierId !== null || hasOtherParty(e)) || !debit || !credit)
    return false;
  return (
    amount(debit.debitAmount).eq(total) &&
    amount(debit.creditAmount).isZero() &&
    amount(credit.creditAmount).eq(total) &&
    amount(credit.debitAmount).isZero()
  );
}

export async function assertSubmittedSackAssetTx(
  tx: DbTransaction,
  companyId: number,
  sackId: number,
  raw: unknown,
  receivingAccountId: number
) {
  const meta = submissionEvidence.parse(raw);
  await assertOriginalSackReceiptAssetTx(tx, companyId, sackId, meta);
  await verifyReceivingAccount(tx, companyId, meta, receivingAccountId);
  const total = new MoneyDecimal(meta.baseTotal).toDecimalPlaces(2);

  const voucherId = await readReclassification(tx, companyId, sackId, meta, total);
  if (voucherId === null) return;
  const voucher = await lockVoucherTx(tx, voucherId, companyId);
  if (
    !matchesPostedSackJournal(voucher, `RETAIL-SACK-SUB-${sackId}`, meta.locationId, meta.submittedDate) ||
    voucher.currency !== "USD" ||
    !new MoneyDecimal(voucher.totalAmount).eq(total) ||
    (await liveReversalOfTx(tx, companyId, voucher.id))
  )
    throw Error("Receiving inventory journal is missing, changed or reversed");
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, voucher.id)))
    .for("update");
  if (!matchesSubmissionEntries(entries, meta, total))
    throw Error("Submission journal no longer reconciles to the exact sack asset");
}
