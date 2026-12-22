import { and, eq, isNull } from "drizzle-orm";
import { db } from "../../db";
import { bankAccounts } from "@shared/schema";
import { getCashLedgerAccountSummary } from "../../services/accounting/cashLedgerAccountSummaryService";
import {
  getCashBankAccountSummary,
} from "../../services/accounting/cash-bank-revaluation/cashBankRevaluationService";
import {
  getHistoricalLedgerBalance,
} from "./accountCurrencyRoutesHelpers";

import type { Response } from "express";
type BookBalance = (kind: "ledger" | "bank") => Promise<number | null>;
type Cash = NonNullable<Awaited<ReturnType<typeof getCashLedgerAccountSummary>>>;
type Bank = NonNullable<Awaited<ReturnType<typeof getCashBankAccountSummary>>>;
type Historical = NonNullable<Awaited<ReturnType<typeof getHistoricalLedgerBalance>>>;
export function displayAmount(cashSummary: Cash | Bank) {
  const displayBalance = cashSummary.currentTranslatedBaseBalance ?? cashSummary.historicalBaseBalance;
  // historicalBaseBalance only covers entries whose currency is fully resolved to a
  // USD base amount. Add back the two missing pieces so the returned balance equals
  // (OB + all_debits − all_credits) — the same formula used by the legacy route:
  //   1. Unresolved opening balance (OB whose currency metadata was never backfilled)
  //   2. Unresolved legacy entry raw net (non-USD entries without a base conversion)
  let balance = Number(displayBalance);
  if (cashSummary.openingBalanceCurrencyUnresolved && cashSummary.unresolvedOpeningBalanceRaw != null) {
    balance += Number(cashSummary.unresolvedOpeningBalanceRaw);
  }
  balance += Number(cashSummary.unresolvedLegacyNetRaw || 0);
  return balance;
}
export async function historicalResponse(
  historical: Historical,
  balanceBasis: string | undefined,
  postedBookBalance: BookBalance,
  res: Response
) {
  if (balanceBasis === "book") {
    const bookBalance = await postedBookBalance("ledger");
    if (bookBalance !== null) {
      return res.json({ balance: bookBalance, balanceBasis: "book", ...historical });
    }
  }
  // historicalBaseBalance = resolved-entry net (USD-denominated).
  // Add back: (1) unresolved OB, (2) unresolved legacy entry raw net.
  // Together these reproduce: OB_signed + total_debits − total_credits.
  let balance = Number(historical.historicalBaseBalance);
  if (historical.openingBalanceCurrencyUnresolved && historical.unresolvedOpeningBalanceRaw != null) {
    balance += Number(historical.unresolvedOpeningBalanceRaw);
  }
  balance += Number(historical.unresolvedLegacyNetRaw || 0);
  return res.json({
    balance,
    currentTranslatedBaseBalance: null,
    translationDifference: null,
    nativeBalancesByCurrency: {},
    totalsProvisional: historical.openingBalanceCurrencyUnresolved || historical.unresolvedLegacyEntryCount > 0,
    ...historical,
  });
}

export async function datedBankResponse(
  companyId: number,
  id: number,
  asOf: string,
  balanceBasis: string | undefined,
  res: Response
) {
  // The revaluation summary has no date cut: a dated bank balance is the
  // engine's (its own opening and its bank-only lines, historical base).
  const [bank] = await db
    .select({ id: bankAccounts.id })
    .from(bankAccounts)
    .where(and(eq(bankAccounts.id, id), eq(bankAccounts.companyId, companyId), isNull(bankAccounts.deletedAt)))
    .limit(1);
  if (!bank) return res.status(404).json({ message: "Account not found" });
  // Loaded on demand: the engine is only needed for a dated bank balance.
  const { getPartyBalance } = await import("../../services/accounting/balances/ledgerBalanceEngine");
  const party = await getPartyBalance(db, { companyId, kind: "bank", id, asOf });
  if (balanceBasis === "book") return res.json({ balance: Number(party?.closing ?? 0), asOf, balanceBasis: "book" });
  return res.json({ balance: Number(party?.historicalBaseClosing ?? 0), asOf });
}
