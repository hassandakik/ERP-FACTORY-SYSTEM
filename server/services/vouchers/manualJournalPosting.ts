import { db } from "../../db";
import { snapshotVoucherEntries, logAudit, buildVoucherChangesForCreate } from "../../routes/helpers/_helpers";
import { postBalancedVoucherTx } from "../accounting/centralPostingEngine";
import { applyEmployeeBalanceDeltasTx } from "../accounting/employeeBalancePosting";
import { createDatabasePostingDependencies } from "../accounting/database-posting-dependencies/databasePostingDependencies";

const postingDependencies = createDatabasePostingDependencies();

/** Posts a manual journal with its employee balances and its audit in one transaction; a replayed request writes nothing. */
export async function postManualJournal(
  request: Parameters<typeof postBalancedVoucherTx>[1],
  userId: string,
  username: string | undefined,
  companyId: number
) {
  return db.transaction(async (tx) => {
    const posted = await postBalancedVoucherTx(tx, request, postingDependencies);

    if (!posted.replayed) {
      await applyEmployeeBalanceDeltasTx({
        tx,
        companyId,
        entries: posted.entries,
      });
      // Wave 16 (B): the rich voucher audit is written in the posting
      // transaction; an audit failure rolls the journal back.
      const auditEntries = await snapshotVoucherEntries(posted.entries, tx);
      await logAudit(
        {
          userId,
          username: username || "unknown",
          companyId,
          action: "create",
          tableName: "vouchers",
          recordId: posted.voucher.id,
          recordIdentifier: posted.voucher.voucherNumber,
          changes: buildVoucherChangesForCreate(posted.voucher, auditEntries),
        },
        tx
      );
    }

    return posted;
  });
}
