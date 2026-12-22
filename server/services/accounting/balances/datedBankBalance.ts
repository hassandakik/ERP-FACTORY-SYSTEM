import { and, eq, isNull } from "drizzle-orm";
import { bankAccounts } from "@shared/schema";
import { db } from "../../../db";

/** A bank account's balance on a date, or null when the company has no such account. */
export async function datedBankBalance(companyId: number, id: number, asOf: string) {
  // The revaluation summary has no date cut: a dated bank balance is the
  // engine's (its own opening and its bank-only lines, historical base).
  const [bank] = await db
    .select({ id: bankAccounts.id })
    .from(bankAccounts)
    .where(and(eq(bankAccounts.id, id), eq(bankAccounts.companyId, companyId), isNull(bankAccounts.deletedAt)))
    .limit(1);
  if (!bank) return null;
  // Loaded on demand: the engine is only needed for a dated bank balance.
  const { getPartyBalance } = await import("./ledgerBalanceEngine");
  const party = await getPartyBalance(db, { companyId, kind: "bank", id, asOf });
  return { book: Number(party?.closing ?? 0), historical: Number(party?.historicalBaseClosing ?? 0) };
}
