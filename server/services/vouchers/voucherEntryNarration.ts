import { voucherEntries } from "@shared/schema";
import { restateVoucherEntryAmountsTx } from "../accounting/replaceVoucherEntriesTx";
import { eq } from "drizzle-orm";
import { db } from "../../db";
import { writeAuditEvent } from "../audit";

/** Wave 12: a narration-only edit of a posted line is audited in its transaction. */
export async function updateVoucherEntryNarration({
  narration,
  previous,
  companyId,
  voucherNumber,
  userId,
  username,
  id,
}: {
  narration: string;
  previous: typeof voucherEntries.$inferSelect;
  companyId: number;
  voucherNumber: string;
  userId: string;
  username: string | undefined;
  id: number;
}) {
  // Wave 12: a narration-only edit of a posted line is audited in its transaction (it was unaudited).
  return await db.transaction(async (tx) => {
    await restateVoucherEntryAmountsTx(tx, { voucherId: previous.voucherId, entryId: id, amounts: { narration } });
    const [written] = await tx.select().from(voucherEntries).where(eq(voucherEntries.id, id));
    await writeAuditEvent(
      {
        userId,
        username: username || "unknown",
        companyId,
        action: "update",
        tableName: "voucher_entries",
        recordId: id,
        recordIdentifier: voucherNumber,
        changes: {
          narration: { old: previous.narration, new: written?.narration ?? null },
          entryRows: { old: [previous], new: written ? [written] : [] },
        },
      },
      tx
    );
    return written;
  });
}
