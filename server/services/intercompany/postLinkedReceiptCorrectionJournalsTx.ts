import { sql } from "drizzle-orm";
import type { CompanyScopedTransaction } from "../security/transactionCompanyScope";
import { loadLinkedReceiptCorrectionJournalsTx } from "./loadLinkedReceiptCorrectionJournalsTx";

type JournalPosting = {
  companyId: number;
  voucherType: "Journal";
  voucherDate: string;
  sourceModule: "INTERCOMPANY_CONTAINER";
  currency: "USD";
  description: string;
  source: { type: string; id: number; revision: string };
  actor: { userId: string; reason: string };
  lines: { ledgerAccountId: number; debit: string; credit: string; narration: string | null }[];
};
type JournalWriter = (input: JournalPosting) => Promise<{ voucher: { id: number }; replayed: boolean }>;
function exactDate(raw: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || raw.startsWith("0000")) return false;
  const date = new Date(raw + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === raw;
}

/**
 * Journal half of the first correction. This posts equal/opposite *new*
 * entries; it cannot edit or cancel the original or change actual payments.
 * Only a linked lifecycle transaction may call it, with the shared audited
 * journal writer bound to that same transaction. This is not an HTTP API.
 */
export async function postLinkedReceiptCorrectionJournalsTx(
  tx: CompanyScopedTransaction,
  input: { companyId: number; receiptId: number; operationVersion: number; expectedPostingDate: string;
    correctionDate: string; replacementDate?: string; actor: { userId: string; reason: string } },
  post: JournalWriter,
) {
  if (input.operationVersion !== 2 || !exactDate(input.correctionDate) ||
    !exactDate(input.expectedPostingDate) ||
    (input.replacementDate !== undefined && (!exactDate(input.replacementDate) ||
      input.replacementDate === input.expectedPostingDate || input.correctionDate !== input.expectedPostingDate)) ||
    !input.actor.userId?.trim() || input.actor.reason.trim().length < 3 || input.actor.reason.length > 1000) {
    throw new Error("Invalid initial linked receipt journal correction");
  }
  const { receipt, documents } = await loadLinkedReceiptCorrectionJournalsTx(tx,input);
  if (receipt.date !== input.expectedPostingDate) throw new Error("Linked receipt posting date has changed");
  // The database guard takes a fiscal shared lock. Check dates even when the
  // historical periodic receipt has no GL legs to post.
  for (const date of new Set([receipt.date,input.correctionDate,input.replacementDate].filter((d):d is string=>!!d))) {
    await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${input.companyId},${date}::date)`);
  }
  const changes: { originalVoucherId: number; compensationVoucherId: number; replacementVoucherId: number | null }[] = [];
  const used = new Set(documents.map(doc=>doc.id));
  for (const doc of documents) {
    const submit = async (reverse: boolean, date: string) => {
      const result = await post({
        companyId:input.companyId, voucherType:"Journal", voucherDate:date,
        sourceModule:"INTERCOMPANY_CONTAINER", currency:"USD",
        description:`${reverse ? "Compensate" : "Repost"} linked receipt ${input.receiptId}, voucher ${doc.id}`,
        source:{type:reverse ? "ic-linked-receipt-compensation" : "ic-linked-receipt-repost",
          id:doc.id,revision:`${input.receiptId}:${input.operationVersion}`},
        actor:input.actor,
        lines:doc.lines.map(line=>({ ledgerAccountId:line.ledgerAccountId, narration:line.narration,
          debit:reverse ? line.credit : line.debit, credit:reverse ? line.debit : line.credit })),
      });
      const id=result.voucher.id;
      if(result.replayed || !Number.isSafeInteger(id) || id<=0 || used.has(id)) {
        throw new Error("Linked receipt journal correction did not create an exact new posting");
      }
      used.add(id);
      return id;
    };
    changes.push({originalVoucherId:doc.id, compensationVoucherId:await submit(true,input.correctionDate),
      replacementVoucherId:input.replacementDate ? await submit(false,input.replacementDate) : null});
  }
  return { tradeId:receipt.tradeId, originalDate:receipt.date, changes };
}
