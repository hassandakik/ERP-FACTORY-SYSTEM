import { eq } from "drizzle-orm";
import { intercompanyAccountLinks, intercompanyLinkRecipients } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import type { StatementHandoverPreview } from "./statementHandoverPreview";

/**
 * Re-creates each reviewed intercompany link on the successor account and
 * deactivates the original link, so future linked activity reaches the
 * destination company. Recipients (users of the other company) are kept.
 */
export async function relinkHandoverTx(
  tx: DbTransaction,
  links: StatementHandoverPreview["data"]["links"],
  originalAccountId: number,
  destinationCompanyId: number,
  successorAccountId: number
) {
  const relinked: { originalLinkId: number; successorLinkId: number }[] = [];
  for (const link of links) {
    const onSource = link.sourceLedgerAccountId === originalAccountId;
    const [created] = await tx
      .insert(intercompanyAccountLinks)
      .values({
        label: link.label,
        sourceCompanyId: onSource ? destinationCompanyId : link.sourceCompanyId,
        sourceLedgerAccountId: onSource ? successorAccountId : link.sourceLedgerAccountId,
        destCompanyId: onSource ? link.destCompanyId : destinationCompanyId,
        destLedgerAccountId: onSource ? link.destLedgerAccountId : successorAccountId,
        active: true,
      })
      .returning({ id: intercompanyAccountLinks.id });
    if (link.recipients.length) {
      await tx
        .insert(intercompanyLinkRecipients)
        .values(link.recipients.map((userId) => ({ linkId: created.id, userId })));
    }
    await tx.update(intercompanyAccountLinks).set({ active: false }).where(eq(intercompanyAccountLinks.id, link.id));
    relinked.push({ originalLinkId: link.id, successorLinkId: created.id });
  }
  return relinked;
}
