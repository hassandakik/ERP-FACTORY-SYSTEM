// Extracted from ./monetaryFxValuationService.ts
import type {
  MonetaryFxCategory,
  MonetaryFxEligibility,
  MonetaryFxKind,
  MonetaryFxRate,
} from "./monetaryFxValuationCore";

export type MonetaryMasterRow = {
  kind: MonetaryFxKind;
  id: number;
  code: string | null;
  name: string;
  account_type: string | null;
  sub_type: string | null;
  deleted: boolean;
  linked_ledger_id: number | null;
  opening_balance: string | null;
  opening_balance_side: string | null;
  opening_balance_native_amount: string | null;
  opening_balance_currency: string | null;
  opening_balance_base_amount: string | null;
};

export type NativeMovementRow = {
  kind: MonetaryFxKind;
  target_id: number;
  entry_currency: string;
  native_net: string;
  historical_base_net: string;
  /** Posted book USD (debit_amount - credit_amount), the balance engine's `closing` basis. */
  posted_net: string;
  unresolved_count: string;
  manual_fx_book_override?: boolean;
};

export interface MonetaryFxValuationRow {
  accountKey: string;
  accountKind: MonetaryFxKind;
  id: number;
  linkedLedgerId: number | null;
  code: string;
  name: string;
  category: MonetaryFxCategory | "needs_review";
  eligibility: MonetaryFxEligibility;
  deleted: boolean;
  nativeBalancesByCurrency: Record<string, string>;
  /** Signed book USD on the historical base-amount basis (base_debit/base_credit, 6 dp). */
  historicalBaseUsd: string | null;
  /**
   * Signed book USD on the posted-amount basis (debit_amount/credit_amount, 2 dp
   * per line): the balance engine's `closing`, which the Accounts list, the
   * Customers list and the Factory Net Position present. Always known; it is
   * the figure a consumer must match before replacing a row.
   */
  bookClosingUsd: string;
  /** Latest active same-date FX correction explicitly approved this account's book value. */
  manualFxBookOverride?: boolean;
  currentTranslatedUsd: string | null;
  translationDifferenceUsd: string | null;
  unresolvedCurrencies: string[];
  unresolvedEntryCount: number;
  unresolvedOpening: boolean;
  openingBookMismatch: boolean;
  provisional: boolean;
}

export interface MonetaryFxValuationResult {
  companyId: number;
  businessDate: string;
  valuationMode: "CURRENT";
  baseCurrency: string;
  bookBalancesModified: false;
  fxVouchersPosted: false;
  accounts: MonetaryFxValuationRow[];
  rates: MonetaryFxRate[];
  /** Saved-rate conflicts do not suppress other currency translations. */
  rateErrorsByCurrency: Record<string, string>;
  eligibleAccountCount: number;
  unresolvedAccountCount: number;
  needsReviewCount: number;
  excludedLedgerAndPartyCounts: {
    excludedMasters: number;
    customerLinkedLedgerMasters: number;
  };
}
