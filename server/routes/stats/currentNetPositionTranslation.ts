// Extracted from ./statsMultiCurrencyRoutes.ts (the current monetary FX translation of the live Net Position payload).
import Decimal from "decimal.js";
import type { getMonetaryFxValuation } from "../../services/accounting/monetary-fx/monetaryFxValuationService";
import {
  applyVerifiedMonetaryFxOverlay,
  type MonetaryNetPositionPayload,
} from "../../services/accounting/monetary-fx-report-overlay/monetaryFxReportOverlay";

type MonetaryFxValuation = Awaited<ReturnType<typeof getMonetaryFxValuation>>;
type MonetaryFxOverlay = ReturnType<typeof applyVerifiedMonetaryFxOverlay>;

const isCashBankKey = (key: string) => key.startsWith("ledger:") || key.startsWith("bank:");

/**
 * The company's current quote of a currency as foreign units per USD (10
 * places), read from the same valuation so no second rate lookup can disagree.
 */
function quoteForeignPerUsd(valuation: MonetaryFxValuation, currency: string): string | null {
  const quote = valuation.rates.find((rate) => rate.currency === currency);
  if (!quote) return null;
  const rate = new Decimal(quote.rate);
  if (!rate.isFinite() || rate.lte(0)) return null;
  return (quote.direction === "FOREIGN_PER_USD" ? rate : new Decimal(1).div(rate)).toDecimalPlaces(10).toFixed(10);
}

/** Provisional accounts that are not waiting for review, with why each is unresolved. */
function unresolvedValuationAccounts(valuation: MonetaryFxValuation) {
  return valuation.accounts
    .filter((account) => account.provisional && account.eligibility !== "needs_review")
    .map((account) => ({
      accountKind: account.accountKind,
      accountKey: account.accountKey,
      id: account.id,
      name: account.name,
      category: account.category,
      openingBalanceCurrencyUnresolved: account.unresolvedOpening,
      openingBookMismatch: account.openingBookMismatch,
      unresolvedLegacyEntryCount: account.unresolvedEntryCount,
      currentRateMissing: account.unresolvedCurrencies.some(
        (currency) => valuation.rateErrorsByCurrency[currency] !== undefined
      ),
      unresolvedTranslationCurrencies: account.unresolvedCurrencies,
    }));
}

/** Marks equity and currency flags of the translated payload. */
function markTranslationFlags(adjusted: MonetaryNetPositionPayload, translated: MonetaryFxOverlay) {
  if (adjusted.equity && adjusted.equity.includedInNetPosition == null) {
    adjusted.equity.includedInNetPosition = false;
  }
  const cashBankApplied = translated.appliedKeys.some(isCashBankKey);
  if (adjusted.currency) {
    if (cashBankApplied) adjusted.currency.currentCashBankTranslationApplied = true;
    else adjusted.currency.currentCashBankTranslationApplied = false;
    adjusted.currency.currentMonetaryTranslationApplied = translated.appliedKeys.length > 0;
  }
}

/** The currency revaluation block of the current snapshot, keeping earlier fields. */
function currentCurrencyRevaluation(
  previous: NonNullable<MonetaryNetPositionPayload["currencyRevaluation"]>,
  valuation: MonetaryFxValuation,
  translated: MonetaryFxOverlay
) {
  // Compatibility figures of the former cash/bank-only translation: the
  // company's current CFA / ZMW quotes (foreign per USD) and the cash/bank
  // share of the translation difference, both read from the same
  // valuation so no second rate lookup can disagree with it.
  const appliedKeySet = new Set(translated.appliedKeys);
  const cashBankDifference = valuation.accounts
    .filter((account) => appliedKeySet.has(account.accountKey) && isCashBankKey(account.accountKey))
    .reduce((sum, account) => sum.plus(account.translationDifferenceUsd ?? 0), new Decimal(0));
  const unresolvedAccounts = unresolvedValuationAccounts(valuation);
  return {
    ...previous,
    valuationMode: "CURRENT",
    currentCfaPerUsd: quoteForeignPerUsd(valuation, "CFA"),
    currentZmwPerUsd: quoteForeignPerUsd(valuation, "ZMW"),
    currentCashBankTranslationDifference: cashBankDifference.toDecimalPlaces(2).toNumber(),
    unresolvedAccounts,
    currentMonetaryTranslationApplied: translated.appliedKeys.length > 0,
    currentMonetaryTranslationDifferenceUsd: translated.currentMonetaryTranslationDifferenceUsd,
    appliedAccountKeys: translated.appliedKeys,
    skippedAccountKeys: translated.skipped,
    unresolvedAccountCount: valuation.unresolvedAccountCount,
    needsReviewCount: valuation.needsReviewCount,
    rateErrorsByCurrency: valuation.rateErrorsByCurrency,
    appliedToCurrentSnapshotOnly: true,
    reportTotalsProvisional:
      Boolean(previous.reportTotalsProvisional) ||
      valuation.unresolvedAccountCount > 0 ||
      valuation.needsReviewCount > 0,
    // Compatibility for existing clients that display the monetary
    // translation status under its former cash/bank-only indicator.
    currentTranslatedLedgerAccountIds: translated.appliedKeys
      .filter((key) => key.startsWith("ledger:"))
      .map((key) => Number(key.slice(7))),
    currentTranslatedBankAccountIds: translated.appliedKeys
      .filter((key) => key.startsWith("bank:"))
      .map((key) => Number(key.slice(5))),
  };
}

/**
 * The live Net Position payload translated at current rates, or the payload
 * itself when it has no forUs/onUs sections.
 */
export function translateCurrentNetPosition(payload: MonetaryNetPositionPayload, valuation: MonetaryFxValuation) {
  if (!payload?.forUs || !payload.onUs) return payload;
  // The source report is cached and shared. Clone before overlay so that
  // repeated reads never apply the same translation a second time.
  const copy = JSON.parse(JSON.stringify(payload)) as MonetaryNetPositionPayload;
  const translated = applyVerifiedMonetaryFxOverlay(copy, valuation, { showFxAsRows: true });
  const adjusted = translated.payload;
  markTranslationFlags(adjusted, translated);
  const previous = adjusted.currencyRevaluation ?? {};
  adjusted.currencyRevaluation = currentCurrencyRevaluation(previous, valuation, translated);
  return adjusted;
}
