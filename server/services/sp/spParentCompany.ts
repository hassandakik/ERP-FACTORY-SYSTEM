import { and, eq, isNull } from "drizzle-orm";
import { companies, ledgerAccounts } from "@shared/schema";
import { db, type DatabaseOrTransaction, type DbTransaction } from "../../db";

/** The company whose agents charge a supplier partner: its own parent (company 1 when none is set). */
export async function spParentCompanyId(companyId: number, database: DatabaseOrTransaction = db): Promise<number> {
  const [company] = await database
    .select({ parentCompanyId: companies.parentCompanyId })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  return company?.parentCompanyId ?? 1;
}

/** The parent company's intercompany account that agent charges of a supplier partner are posted against. */
export async function spParentIntercompanyAccount(companyId: number, tx: DbTransaction) {
  const parentCompanyId = await spParentCompanyId(companyId, tx);
  const [account] = await tx
    .select({ id: ledgerAccounts.id, companyId: ledgerAccounts.companyId })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, parentCompanyId),
        eq(ledgerAccounts.subType, "hadi_sp_intercompany"),
        isNull(ledgerAccounts.deletedAt)
      )
    );
  if (!account)
    throw new Error("Parent company intercompany account not found (SP-IC). Run startup migrations or contact admin.");
  return { id: account.id, companyId: parentCompanyId };
}
