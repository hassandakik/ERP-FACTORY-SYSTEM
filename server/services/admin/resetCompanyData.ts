import { db } from "../../db";
import { vouchers, accountingPostingRequests } from "@shared/schema";
import { and, eq, inArray } from "drizzle-orm";
import {
  refuseClosingVouchers,
  chunk,
  ID_CHUNK_SIZE,
  RESET_AUDIT_TABLE,
  HARD_RESET_IDENTIFIER,
  AUDIT_MAX_ROWS,
  auditPages,
} from "./companyResetAudit";
import { deleteLinesOfVouchersTx } from "../accounting/voucher-entry-writes/voucherEntryWrites";
import { writeAuditEvent } from "../audit";

interface ResetCompanyDataInput {
  companyId: number;
  voucherTypesToDelete: string[];
  auditActor: { userId: string; username: string };
}

export function resetCompanyData({ companyId, voucherTypesToDelete, auditActor }: ResetCompanyDataInput) {
  return db.transaction(async (tx) => {
    const vouchersToDelete = await tx
      .select({
        id: vouchers.id,
        voucherType: vouchers.voucherType,
        voucherNumber: vouchers.voucherNumber,
        voucherDate: vouchers.voucherDate,
        totalAmount: vouchers.totalAmount,
      })
      .from(vouchers)
      .where(and(eq(vouchers.companyId, companyId), inArray(vouchers.voucherType, voucherTypesToDelete)))
      .orderBy(vouchers.id);
    const voucherIds = vouchersToDelete.map((v) => v.id);

    await refuseClosingVouchers(tx, voucherIds);

    let deletedEntryCount = 0;
    let deletedPostingRequestCount = 0;
    for (const ids of chunk(voucherIds, ID_CHUNK_SIZE)) {
      // Engine-posted vouchers keep a posting-request identity whose FK is
      // ON DELETE RESTRICT; drop it first, as
      // deleteInfrastructurePostingIdentityForVoucherTx does per voucher.
      const postingRequests = await tx
        .delete(accountingPostingRequests)
        .where(inArray(accountingPostingRequests.voucherId, ids))
        .returning({ id: accountingPostingRequests.id });
      deletedPostingRequestCount += postingRequests.length;
      // Then the lines, then the vouchers (respecting foreign keys).
      deletedEntryCount += await deleteLinesOfVouchersTx(tx, ids);
      await tx.delete(vouchers).where(and(eq(vouchers.companyId, companyId), inArray(vouchers.id, ids)));
    }

    // Summary by type
    const typeSummary = voucherTypesToDelete.map((type) => ({
      type,
      count: vouchersToDelete.filter((v) => v.voucherType === type).length,
    }));

    await writeAuditEvent(
      {
        ...auditActor,
        companyId,
        action: "delete",
        tableName: RESET_AUDIT_TABLE,
        recordIdentifier: HARD_RESET_IDENTIFIER,
        changes: {
          summary: {
            old: {
              deletedVouchers: vouchersToDelete.length,
              deletedEntries: deletedEntryCount,
              deletedPostingRequests: deletedPostingRequestCount,
              typeSummary,
              vouchersRecordedInFull: vouchersToDelete.length <= AUDIT_MAX_ROWS,
            },
          },
          vouchers: {
            old: auditPages(
              vouchersToDelete.map((v) => ({
                id: v.id,
                voucherNumber: v.voucherNumber,
                voucherType: v.voucherType,
                voucherDate: v.voucherDate,
                amount: v.totalAmount || "0",
              }))
            ),
          },
        },
      },
      tx
    );

    return { deletedVoucherCount: vouchersToDelete.length, deletedEntryCount, typeSummary };
  });
}
