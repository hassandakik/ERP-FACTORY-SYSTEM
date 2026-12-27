import { db } from "../../db";
import { ledgerAccounts, bankAccounts, locations } from "@shared/schema";
import { and, eq, isNull, inArray } from "drizzle-orm";
import { GOLDEN_COAST_PHASE1_LEDGER_SUBTYPES } from "../accounting/golden-coast-posting/goldenCoastPosting";

export async function loadPhase1Accounts(companyId: number) {
  const [phase1Ledgers, cashLedgers, banks, companyLocations] = await Promise.all([
    db
      .select({
        id: ledgerAccounts.id,
        code: ledgerAccounts.code,
        name: ledgerAccounts.name,
        accountType: ledgerAccounts.accountType,
        subType: ledgerAccounts.subType,
      })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.companyId, companyId),
          eq(ledgerAccounts.active, true),
          isNull(ledgerAccounts.deletedAt),
          inArray(ledgerAccounts.subType, GOLDEN_COAST_PHASE1_LEDGER_SUBTYPES)
        )
      ),
    db
      .select({
        id: ledgerAccounts.id,
        code: ledgerAccounts.code,
        name: ledgerAccounts.name,
        accountType: ledgerAccounts.accountType,
        subType: ledgerAccounts.subType,
      })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.companyId, companyId),
          eq(ledgerAccounts.active, true),
          isNull(ledgerAccounts.deletedAt),
          inArray(ledgerAccounts.accountType, ["Cash", "Bank"])
        )
      ),
    db
      .select({
        id: bankAccounts.id,
        code: bankAccounts.code,
        name: bankAccounts.name,
        bankName: bankAccounts.bankName,
      })
      .from(bankAccounts)
      .where(and(eq(bankAccounts.companyId, companyId), eq(bankAccounts.active, true), isNull(bankAccounts.deletedAt))),
    db
      .select({ id: locations.id, code: locations.code, name: locations.name })
      .from(locations)
      .where(and(eq(locations.companyId, companyId), eq(locations.active, true), isNull(locations.deletedAt))),
  ]);

  const foundSubTypes = new Set(phase1Ledgers.map((account) => account.subType).filter(Boolean));
  const missingRequiredSubTypes = GOLDEN_COAST_PHASE1_LEDGER_SUBTYPES.filter((subType) => !foundSubTypes.has(subType));
  return {
    ledgerAccounts: phase1Ledgers,
    cashLedgerAccounts: cashLedgers,
    bankAccounts: banks,
    locations: companyLocations,
    missingRequiredSubTypes,
  };
}
