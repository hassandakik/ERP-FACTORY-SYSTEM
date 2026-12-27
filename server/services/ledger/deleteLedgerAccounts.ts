import { db } from "../../db";
import { ledgerAccounts } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { logAudit } from "../../routes/helpers/_helpers";

interface DeleteLedgerAccountsInput {
  id: number;
  companyId: number;
  account: { name: string; code: string; accountType: string };
  userId: string;
  sessionUsername: string | undefined;
}

export function deleteLedgerAccounts({ id, companyId, account, userId, sessionUsername }: DeleteLedgerAccountsInput) {
  return db.transaction(async (tx) => {
    await tx
      .update(ledgerAccounts)
      .set({ deletedAt: new Date(), active: false })
      .where(and(eq(ledgerAccounts.id, id), eq(ledgerAccounts.companyId, companyId)));
    await logAudit(
      {
        userId,
        username: sessionUsername || "unknown",
        companyId,
        action: "delete",
        tableName: "ledger_accounts",
        recordId: id,
        recordIdentifier: account.name,
        changes: {
          name: { old: account.name },
          code: { old: account.code },
          accountType: { old: account.accountType },
          reason: { new: "bulk-delete of empty accounts" },
        },
      },
      tx
    );
  });
}
