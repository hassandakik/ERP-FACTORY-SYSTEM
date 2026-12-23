import { and, eq, isNull } from "drizzle-orm";
import { db } from "../../db";
import { bankAccounts } from "@shared/schema";
export async function datedBankBalance(companyId: number, id: number, asOf: string) {
  const [bank] = await db
    .select({ id: bankAccounts.id })
    .from(bankAccounts)
    .where(and(eq(bankAccounts.id, id), eq(bankAccounts.companyId, companyId), isNull(bankAccounts.deletedAt)))
    .limit(1);
  if (!bank) return null;
  // Loaded on demand: the engine is only needed for a dated bank balance.
  const { getPartyBalance } = await import("../../services/accounting/balances/ledgerBalanceEngine");
  const party = await getPartyBalance(db, { companyId, kind: "bank", id, asOf });
  return { party };
}
