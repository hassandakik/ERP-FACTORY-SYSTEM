// Extracted from ./update.ts
import { assertPostingLedgerLeavesTx } from "../../../services/accounting/postableLedgerAccountPolicy";
import { type DbTransaction } from "../../../db";
import { voucherEntries } from "@shared/schema";
import { eq } from "drizzle-orm";
import {
  linkCustomerLedgerTargets,
  type ReplacementEntryInput,
  type ReplacementEntryTargets,
} from "../../../services/accounting/voucher/voucherEntryReplacement";

export async function replaceVoucherEntries(
  tx: DbTransaction,
  companyId: number,
  id: number,
  replacementTargets: ReplacementEntryTargets[],
  entries: ReplacementEntryInput[]
) {
  const targets = await linkCustomerLedgerTargets(tx, companyId, replacementTargets);
  await assertPostingLedgerLeavesTx(
    tx,
    companyId,
    targets.flatMap((target) => (target.ledgerAccountId == null ? [] : [target.ledgerAccountId]))
  );
  await tx.delete(voucherEntries).where(eq(voucherEntries.voucherId, id));
  for (const [index, entry] of entries.entries()) {
    await tx.insert(voucherEntries).values({
      voucherId: id,
      ...targets[index],
      debitAmount: String(entry.debitAmount || "0"),
      creditAmount: String(entry.creditAmount || "0"),
      narration: typeof entry.narration === "string" ? entry.narration : "",
    });
  }
}
