import { db } from "../../db";
import { ledgerAccounts } from "@shared/schema";
import { asc, sql, type SQL } from "drizzle-orm";

interface LoadLedgerAccountsPageInput {
  postingPicker: boolean;
  where: SQL<unknown> | undefined;
  limit: number;
  offset: number;
}

export async function loadLedgerAccountsPage({ postingPicker, where, limit, offset }: LoadLedgerAccountsPageInput) {
  const dataQuery = postingPicker
    ? db
        .select({
          id: ledgerAccounts.id,
          code: ledgerAccounts.code,
          name: ledgerAccounts.name,
          accountType: ledgerAccounts.accountType,
          subType: ledgerAccounts.subType,
          parentId: ledgerAccounts.parentId,
          active: ledgerAccounts.active,
          isHidden: ledgerAccounts.isHidden,
        })
        .from(ledgerAccounts)
        .where(where)
        .orderBy(asc(ledgerAccounts.code), asc(ledgerAccounts.id))
        .limit(limit)
        .offset(offset)
    : db
        .select()
        .from(ledgerAccounts)
        .where(where)
        .orderBy(asc(ledgerAccounts.code), asc(ledgerAccounts.id))
        .limit(limit)
        .offset(offset);

  const [countRows, data] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(ledgerAccounts)
      .where(where),
    dataQuery,
  ]);

  const total = countRows[0]?.total ?? 0;
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  return { total, totalPages, data };
}
