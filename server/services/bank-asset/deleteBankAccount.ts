import { db } from "../../db";
import { lockAccountRow, countAccountLines } from "../accounting/account/accountHistoryPolicy";
import { bankAccounts } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import {
  BankAccountRouteError,
  BANK_ACCOUNT_DELETE_HAS_OPENING_MESSAGE,
  BANK_ACCOUNT_DELETE_HAS_OPENING_CODE,
  BANK_ACCOUNT_DELETE_HAS_LINES_CODE,
} from "./bankAccountRules";
import { toMoney } from "../../lib/money";
import { logAudit } from "../../routes/helpers/_helpers";

interface DeleteBankAccountInput {
  id: number;
  companyId: number;
  userId: string;
  sessionUsername: string | undefined;
}

export function deleteBankAccount({ id, companyId, userId, sessionUsername }: DeleteBankAccountInput) {
  return db.transaction(async (tx) => {
    await lockAccountRow(tx, "bank_accounts", id);
    const [existing] = await tx
      .select()
      .from(bankAccounts)
      .where(and(eq(bankAccounts.id, id), eq(bankAccounts.companyId, companyId)));
    if (!existing) throw new BankAccountRouteError(404, "Bank account not found");
    // Wave 18 (B): the opening and the linked ledger's lines count too.
    if (!toMoney(existing.openingBalance).isZero()) {
      throw new BankAccountRouteError(
        409,
        BANK_ACCOUNT_DELETE_HAS_OPENING_MESSAGE,
        BANK_ACCOUNT_DELETE_HAS_OPENING_CODE
      );
    }
    const lines = await countAccountLines(tx, [
      ["bank_account_id", id],
      ["ledger_account_id", existing.linkedLedgerId],
    ]);
    if (lines.any > 0) {
      throw new BankAccountRouteError(
        409,
        `Cannot delete bank account: ${lines.any} voucher entries exist`,
        BANK_ACCOUNT_DELETE_HAS_LINES_CODE
      );
    }
    await tx
      .update(bankAccounts)
      .set({ deletedAt: new Date(), active: false })
      .where(and(eq(bankAccounts.id, id), eq(bankAccounts.companyId, companyId)));
    await logAudit(
      {
        userId,
        username: sessionUsername || "unknown",
        companyId,
        action: "delete",
        tableName: "bank_accounts",
        recordId: existing.id,
        recordIdentifier: existing.name,
        changes: {
          name: { old: existing.name, new: null },
          code: { old: existing.code, new: null },
          openingBalance: { old: existing.openingBalance || "0", new: null },
          openingBalanceSide: { old: existing.openingBalanceSide || null, new: null },
        },
      },
      tx
    );
  });
}
