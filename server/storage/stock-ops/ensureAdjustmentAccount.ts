// Extracted from ./createStockAdjustmentTx.ts
import { and, eq } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import * as schema from "@shared/schema";

export async function ensureAdjustmentAccount(tx: DbTransaction, companyId: number) {
  const code = "STOCK_ADJUSTMENT",
    name = "Stock Adjustment (Production/Consumption)",
    accountType = "Indirect Expense",
    openingBalanceSide = "Dr";
  // System adjustment accounts are unique by (company_id, code). A soft-deleted
  // row still owns that unique key, so filtering deleted rows out and inserting
  // a replacement raises a unique-constraint error. Reuse/reactivate the
  // canonical row instead. The upsert also closes the race where two different
  // vouchers create the system account at the same time.
  let [account] = await tx
    .select()
    .from(schema.ledgerAccounts)
    .where(and(eq(schema.ledgerAccounts.companyId, companyId), eq(schema.ledgerAccounts.code, code)))
    .limit(1);

  if (account?.deletedAt || account?.active === false) {
    [account] = await tx
      .update(schema.ledgerAccounts)
      .set({
        name,
        accountType,
        subType: accountType,
        openingBalanceSide,
        active: true,
        isHidden: false,
        deletedAt: null,
      })
      .where(eq(schema.ledgerAccounts.id, account.id))
      .returning();
  }

  if (!account) {
    [account] = await tx
      .insert(schema.ledgerAccounts)
      .values({
        companyId: companyId,
        code,
        name,
        accountType,
        subType: accountType,
        openingBalance: "0",
        openingBalanceSide,
      })
      .onConflictDoUpdate({
        target: [schema.ledgerAccounts.companyId, schema.ledgerAccounts.code],
        set: {
          name,
          accountType,
          subType: accountType,
          openingBalanceSide,
          active: true,
          isHidden: false,
          deletedAt: null,
        },
      })
      .returning();
  }
  return account.id;
}
