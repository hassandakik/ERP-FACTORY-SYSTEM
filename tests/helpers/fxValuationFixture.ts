/** One monetary account and one whole-company valuation, as the FX valuation service returns them. */
import type {
  MonetaryFxValuationResult,
  MonetaryFxValuationRow,
} from "../../server/services/accounting/monetary-fx/monetaryFxValuationService";

export function fxAccount(
  accountKind: MonetaryFxValuationRow["accountKind"],
  id: number,
  bookUsd: string,
  currentTranslatedUsd: string | null,
  over: Partial<MonetaryFxValuationRow> = {}
): MonetaryFxValuationRow {
  const category = accountKind === "customer" ? "customer" : "cash_bank";
  return {
    accountKey: `${accountKind}:${id}`,
    accountKind,
    id,
    linkedLedgerId: null,
    code: `A${id}`,
    name: `Account ${id}`,
    category,
    eligibility: category,
    deleted: false,
    nativeBalancesByCurrency: { CFA: "61200.000000" },
    historicalBaseUsd: bookUsd,
    bookClosingUsd: bookUsd,
    currentTranslatedUsd,
    translationDifferenceUsd:
      currentTranslatedUsd === null ? null : (Number(currentTranslatedUsd) - Number(bookUsd)).toFixed(6),
    unresolvedCurrencies: [],
    unresolvedEntryCount: 0,
    unresolvedOpening: false,
    openingBookMismatch: false,
    provisional: false,
    ...over,
  };
}

export function fxValuation(accounts: MonetaryFxValuationRow[]): MonetaryFxValuationResult {
  return {
    companyId: 101,
    businessDate: "2026-10-27",
    valuationMode: "CURRENT",
    baseCurrency: "USD",
    bookBalancesModified: false,
    fxVouchersPosted: false,
    accounts,
    rates: [{ currency: "CFA", rate: "612", direction: "FOREIGN_PER_USD", effectiveDate: "2026-10-27" }],
    rateErrorsByCurrency: {},
    eligibleAccountCount: accounts.length,
    unresolvedAccountCount: 0,
    needsReviewCount: 0,
    excludedLedgerAndPartyCounts: { excludedMasters: 0, customerLinkedLedgerMasters: 0 },
  };
}
