import { assertPostingLedgerLeavesTx } from "../../accounting/postableLedgerAccountPolicy";
import { type DbTransaction } from "../../../db";
import {
  linkCustomerLedgerTargets,
  type ReplacementEntryInput,
  type ReplacementEntryTargets,
} from "../../accounting/voucher/voucherEntryReplacement";
import {
  deleteLinesOfVoucherTx,
  insertVoucherEntriesTx,
} from "../../accounting/voucher-entry-writes/voucherEntryWrites";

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
  await deleteLinesOfVoucherTx(tx, id);
  for (const [index, entry] of entries.entries()) {
    await insertVoucherEntriesTx(tx, {
      voucherId: id,
      ...targets[index],
      debitAmount: String(entry.debitAmount || "0"),
      creditAmount: String(entry.creditAmount || "0"),
      narration: typeof entry.narration === "string" ? entry.narration : "",
    });
  }
}
