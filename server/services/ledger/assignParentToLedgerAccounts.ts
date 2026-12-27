import { db } from "../../db";
import { ledgerAccounts } from "@shared/schema";
import { and, inArray, eq, isNull } from "drizzle-orm";
import { HttpError } from "../../lib/httpHandlers";
import { logAudit } from "../../routes/helpers/_helpers";

interface AssignParentToLedgerAccountsInput {
  ids: number[];
  companyId: number;
  newParentId: number | null;
  userId: string;
  sessionUsername: string | undefined;
}

export function assignParentToLedgerAccounts({
  ids,
  companyId,
  newParentId,
  userId,
  sessionUsername,
}: AssignParentToLedgerAccountsInput) {
  return db.transaction(async (tx) => {
    const locked = await tx
      .select()
      .from(ledgerAccounts)
      .where(
        and(inArray(ledgerAccounts.id, ids), eq(ledgerAccounts.companyId, companyId), isNull(ledgerAccounts.deletedAt))
      )
      .for("update");
    if (locked.length !== ids.length) {
      throw new HttpError(404, "Account not found");
    }
    if (newParentId !== null) {
      const [parent] = await tx
        .select({ id: ledgerAccounts.id })
        .from(ledgerAccounts)
        .where(
          and(
            eq(ledgerAccounts.id, newParentId),
            eq(ledgerAccounts.companyId, companyId),
            isNull(ledgerAccounts.deletedAt)
          )
        );
      if (!parent) throw new HttpError(400, `Parent account ${newParentId} not found`);
    }
    const updatedRows = [];
    for (const before of locked) {
      if (before.parentId === newParentId) {
        updatedRows.push(before);
        continue;
      }
      const [updated] = await tx
        .update(ledgerAccounts)
        .set({ parentId: newParentId })
        .where(eq(ledgerAccounts.id, before.id))
        .returning();
      await logAudit(
        {
          userId,
          username: sessionUsername || "unknown",
          companyId,
          action: "update",
          tableName: "ledger_accounts",
          recordId: updated.id,
          recordIdentifier: updated.name,
          changes: {
            parentId: { old: before.parentId ?? null, new: updated.parentId ?? null },
            reason: { new: "bulk-assign-parent" },
          },
        },
        tx
      );
      updatedRows.push(updated);
    }
    return updatedRows;
  });
}
