import { db } from "../../db";
import { ledgerAccounts } from "@shared/schema";
import { eq } from "drizzle-orm";
import { logAudit } from "../../routes/helpers/_helpers";

interface DeleteLedgerAccountInput {
  accountId: number;
  companyId: number;
  existingAccount: {
    id: number;
    name: string;
    code: string;
    accountType: string;
    subType: string | null;
    openingBalance: string | null;
    openingBalanceSide: string | null;
  };
  userId: string;
  sessionUsername: string | undefined;
}

export function deleteLedgerAccount({
  accountId,
  companyId,
  existingAccount,
  userId,
  sessionUsername,
}: DeleteLedgerAccountInput) {
  return db.transaction(async (tx) => {
    await tx
      .update(ledgerAccounts)
      .set({ deletedAt: new Date(), active: false })
      .where(eq(ledgerAccounts.id, accountId));
    await logAudit(
      {
        userId,
        username: sessionUsername || "unknown",
        companyId,
        action: "delete",
        tableName: "ledger_accounts",
        recordId: existingAccount.id,
        recordIdentifier: existingAccount.name,
        changes: {
          name: { old: existingAccount.name },
          code: { old: existingAccount.code },
          accountType: { old: existingAccount.accountType },
          subType: { old: existingAccount.subType || null },
          openingBalance: { old: existingAccount.openingBalance || "0" },
          openingBalanceSide: { old: existingAccount.openingBalanceSide || null },
        },
      },
      tx
    );
  });
}
