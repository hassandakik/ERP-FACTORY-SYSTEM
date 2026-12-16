import { eq, sql } from "drizzle-orm";
import { intercompanyDestinationReceipts as receipts } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { LinkedReceiptCorrectionBlocked } from "./LinkedReceiptCorrectionBlocked";
import type { loadLinkedReceiptHoldStateTx } from "./holdLinkedReceiptTx";
import { verifyLinkedReceiptJournalsTx } from "./verifyLinkedReceiptJournals";

type LockedReceipt = Awaited<ReturnType<typeof loadLinkedReceiptHoldStateTx>>;
type Request = {
  companyId: number;
  receiptId: number;
  expectedVersion: number;
  expectedPostingDate: string;
  postingDate: string;
  businessDay: string;
  actor: { userId: string; reason: string };
};
const deny = (reason: string): never => {
  throw new LinkedReceiptCorrectionBlocked("LINKED_RECEIPT_HOLD_STATE", reason);
};

/** Date-only accounting correction; no stock replay or warehouse mutation. */
export async function redateGitLinkedReceiptTx(tx: DbTransaction, x: Request, current: LockedReceipt) {
  if (
    current.basis !== "git" ||
    current.state !== "active" ||
    current.hold ||
    current.version !== 1 ||
    x.expectedVersion !== current.version ||
    current.postingDate !== x.expectedPostingDate ||
    current.originalPostingDate !== current.postingDate
  ) {
    deny("Only an active, unchanged offload can use this date-only correction. Refresh before trying again.");
  }
  const target = new Date(x.postingDate + "T00:00:00Z");
  if (isInvalidReceiptDate(target, x)) {
    deny("Select a different date in the same open accounting month that is not in the future.");
  }
  const [eligible] = (
    await tx.execute<{ eligible: boolean }>(sql`
    SELECT public.erp_git_receipt_v2_date_only_eligible(${x.companyId},${x.receiptId}) AS eligible
  `)
  ).rows;
  if (eligible?.eligible !== true) {
    deny(
      "This receipt does not have verified zero-COGS settlement or has other linked accounting. No date was changed."
    );
  }
  for (const day of [x.expectedPostingDate, x.postingDate].sort()) {
    await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${x.companyId},${day}::date)`);
  }
  const [receipt] = await tx.select().from(receipts).where(eq(receipts.id, x.receiptId));
  if (!receipt || receipt.destinationCompanyId !== x.companyId || receipt.tradeId !== current.tradeId) {
    return deny("Linked receipt identity changed.");
  }
  const { receiptJournal: journal } = await verifyLinkedReceiptJournalsTx(tx, receipt, []);
  if (!journal || journal.id !== receipt.receiptVoucherId)
    return deny("The original inventory/GIT journal is not verified.");
  const version = current.version + 1;
  const transition = {
    action: "correct-date",
    mode: "git-v2-date-only",
    dateOnly: true,
    state: "active",
    version,
    receiptId: x.receiptId,
    tradeId: current.tradeId,
    destinationCompanyId: x.companyId,
    originalPostingDate: current.originalPostingDate,
    previousPostingDate: x.expectedPostingDate,
    postingDate: x.postingDate,
    voucherIds: [journal.id],
    reason: x.actor.reason.trim(),
  } as const;
  const audit = (
    await tx.execute<{ id: number }>(sql`
    INSERT INTO public.intercompany_audit_events
      (event_key,relationship_id,source_company_id,actor_user_id,event_type,source_reference,payload)
    VALUES (${`ic-linked-receipt-lifecycle:${x.receiptId}:${version}`},${current.relationshipId},
      ${current.sourceCompanyId},${x.actor.userId},'intercompany-linked-receipt-lifecycle',
      ${String(current.containerId)},${JSON.stringify(transition)}::jsonb) RETURNING id
  `)
  ).rows;
  if (audit.length !== 1) throw new Error("The linked offload date correction could not be audited");
  await tx.execute(sql`SELECT set_config('app.linked_receipt_date_event_id',${String(audit[0].id)},true)`);
  const updated = await tx.execute(sql`
    UPDATE public.vouchers SET voucher_date=${x.postingDate}::date,effective_date=${x.postingDate}::date
    WHERE company_id=${x.companyId} AND id=${journal.id}
    RETURNING id
  `);
  await tx.execute(sql`SELECT set_config('app.linked_receipt_date_event_id','',true)`);
  if (updated.rows.length !== 1) throw new Error("The linked journal date was not updated atomically");
  return transition;
}

function isInvalidReceiptDate(target: Date, x: Request) {
  return (
    !Number.isFinite(target.getTime()) ||
    target.toISOString().slice(0, 10) !== x.postingDate ||
    x.postingDate === x.expectedPostingDate ||
    x.postingDate > x.businessDay ||
    x.postingDate.slice(0, 7) !== x.expectedPostingDate.slice(0, 7)
  );
}
