import { ledgerAccounts } from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../db";
import { findLedgerAccountByRoleName } from "../accounting/ledgerRoleIdentity";

/** The contra account for salary-deduction repayments (DR Salary Payable / CR Factory Worker Advances: salary deductions don't touch cash). */
export async function findOrCreateSalaryPayableAccount(companyId: number) {
  let payableAcct: { id: number; name: string } | undefined = await findLedgerAccountByRoleName(
    db,
    companyId,
    "Factory Workers Salary Payable"
  );
  if (!payableAcct) {
    const [maxCodeRow] = await db
      .select({ maxCode: sql<string>`MAX(${ledgerAccounts.code})` })
      .from(ledgerAccounts)
      .where(eq(ledgerAccounts.companyId, companyId));
    const nextCode = String((parseInt(maxCodeRow?.maxCode || "1000") || 1000) + 1);
    [payableAcct] = await db
      .insert(ledgerAccounts)
      .values({
        companyId,
        code: nextCode,
        name: "Factory Workers Salary Payable",
        accountType: "Accounts Payable",
        openingBalance: "0",
        openingBalanceSide: "Cr",
      })
      .returning({ id: ledgerAccounts.id, name: ledgerAccounts.name });
  }
  return payableAcct;
}

/** "Factory Worker Advances", created as an active asset account when the company has none. */
export async function findOrCreateWorkerAdvancesAccountTx(tx: DbTransaction, companyId: number) {
  let advancesAccount: { id: number } | undefined = await findLedgerAccountByRoleName(
    tx,
    companyId,
    "Factory Worker Advances"
  );
  if (!advancesAccount) {
    const maxCodeResult = await tx
      .select({ maxCode: sql<number | null>`MAX(CAST(code AS INTEGER))` })
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.companyId, companyId), sql`code ~ '^\\d+$'`));
    const nextCode = String((maxCodeResult[0]?.maxCode ?? 0) + 1);
    [advancesAccount] = await tx
      .insert(ledgerAccounts)
      .values({
        companyId,
        code: nextCode,
        name: "Factory Worker Advances",
        accountType: "Asset",
        active: true,
        isHidden: false,
      })
      .returning();
  }
  return advancesAccount;
}
