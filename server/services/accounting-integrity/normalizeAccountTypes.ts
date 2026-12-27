import { db } from "../../db";
import { ledgerAccounts } from "@shared/schema";
import { and, eq, inArray } from "drizzle-orm";
import { logAudit } from "../../routes/helpers/_helpers";

interface NormalizeAccountTypesInput {
  fixable: { canonicalType: string | null; id: number; code: string; name: string; accountType: string }[];
  companyId: number;
  userId: string;
  sessionUsername: string | undefined;
}

export function normalizeAccountTypes({ fixable, companyId, userId, sessionUsername }: NormalizeAccountTypesInput) {
  return db.transaction(async (tx) => {
    for (const account of fixable) {
      const accountType = account.canonicalType;
      if (accountType === null) continue;
      await tx
        .update(ledgerAccounts)
        .set({ accountType })
        .where(
          and(
            eq(ledgerAccounts.companyId, companyId),
            inArray(ledgerAccounts.id, [account.id]),
            eq(ledgerAccounts.accountType, account.accountType)
          )
        );
    }
    // Wave 16 (B): audited in the same transaction.
    if (fixable.length > 0) {
      await logAudit(
        {
          userId,
          username: sessionUsername || "unknown",
          companyId,
          action: "update",
          tableName: "ledger_accounts",
          recordIdentifier: "account-type-normalization",
          changes: {
            accountType: {
              old: fixable.map((account) => ({ id: account.id, type: account.accountType })),
              new: fixable.map((account) => ({ id: account.id, type: account.canonicalType })),
            },
          },
        },
        tx
      );
    }
  });
}
