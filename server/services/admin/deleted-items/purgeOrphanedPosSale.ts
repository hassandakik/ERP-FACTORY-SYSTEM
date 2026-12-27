import { db } from "../../../db";
import { vouchers, voucherEntries, salesItems } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { PermanentDeleteRefused, ORPHANED_POS_POSTED_MESSAGE } from "./permanent-delete-helpers";
import { writeAuditEvent } from "../../audit";

interface PurgeOrphanedPosSaleInput {
  itemId: number;
  companyId: number;
  sessionUserId: string | undefined;
  sessionUsername: string | undefined;
}

export function purgeOrphanedPosSale({ itemId, companyId, sessionUserId, sessionUsername }: PurgeOrphanedPosSaleInput) {
  return db.transaction(async (tx) => {
    const [voucher] = await tx
      .select()
      .from(vouchers)
      .where(and(eq(vouchers.id, itemId), eq(vouchers.companyId, companyId)))
      .for("update");
    const entries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, itemId));
    const items = await tx.select().from(salesItems).where(eq(salesItems.voucherId, itemId));
    if (entries.length > 0 || items.length > 0) throw new PermanentDeleteRefused(ORPHANED_POS_POSTED_MESSAGE);
    await tx.delete(vouchers).where(and(eq(vouchers.id, itemId), eq(vouchers.companyId, companyId)));
    await writeAuditEvent(
      {
        userId: sessionUserId ?? "unknown",
        username: sessionUsername || "unknown",
        companyId: companyId,
        action: "delete",
        tableName: "vouchers",
        recordId: itemId,
        recordIdentifier: voucher?.voucherNumber ?? null,
        changes: {
          permanentDelete: { new: true },
          orphanedPosSale: { new: true },
          voucher: { old: voucher ?? null },
        },
      },
      tx
    );
  });
}
