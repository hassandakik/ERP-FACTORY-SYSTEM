import { db } from "../../../db";
import { ledgerAccounts } from "@shared/schema";
import { and, eq, isNull, asc } from "drizzle-orm";
import { ledgerPostingLeafCondition } from "../../accounting/postableLedgerAccountPolicy";

export async function loadContainerAccountOptions(companyId: number) {
  const rows = await db
    .select({
      id: ledgerAccounts.id,
      code: ledgerAccounts.code,
      name: ledgerAccounts.name,
      accountType: ledgerAccounts.accountType,
    })
    .from(ledgerAccounts)
    .where(
      and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.active, true), isNull(ledgerAccounts.deletedAt))
    )
    .orderBy(asc(ledgerAccounts.code), asc(ledgerAccounts.name));

  // Keep every historical account name in the response, but derive
  // posting eligibility with the same WHERE predicate used by voucher
  // and paginated posting pickers. Avoid evaluating the correlated
  // leaf predicate as a projected expression.
  const eligibleRows = await db
    .select({ id: ledgerAccounts.id })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.active, true),
        isNull(ledgerAccounts.deletedAt),
        ledgerPostingLeafCondition(companyId)
      )
    );
  const eligibleIds = new Set(eligibleRows.map((account) => account.id));
  return rows.map((account) => ({ ...account, isPostingLeaf: eligibleIds.has(account.id) }));
}
