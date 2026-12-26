import { revisedHistoricalSourcePurchaseSql } from "../../services/intercompany/importedPurchaseDaybook";

// Match the posting engine's identities, not voucher narration.
// Covers the one-time Properties centralization transfers (OTW POs, supplier
// balances, parent credit and freight handovers): non-cash migration journals
// that stay in the ledger and exports but are hidden from Daybook by default.
const HISTORICAL_OTW_EXCLUSION = `NOT EXISTS (
  SELECT 1 FROM accounting_posting_requests otw
  WHERE otw.company_id = v.company_id AND otw.voucher_id = v.id
    AND otw.source_type IN (
      'properties-historical-otw-destination',
      'properties-historical-otw-source-po',
      'properties-historical-otw-sale',
      'properties-historical-otw-cost',
      'properties-historical-otw-release-old-purchases',
      'properties-historical-otw-release-old-git',
      'properties-supplier-cutover-source',
      'properties-supplier-cutover-target',
      'properties-parent-credit-out',
      'properties-parent-credit-in',
      'properties-freight-handover-out',
      'properties-freight-handover-in'
    )
    AND NOT (otw.source_type = 'properties-historical-otw-source-po' AND ${revisedHistoricalSourcePurchaseSql})
)`;

export function shouldHideDaybookHistoricalOtw(value: unknown): boolean {
  return value === "1";
}

export function daybookHistoricalOtwFilter(value: unknown): string[] {
  return shouldHideDaybookHistoricalOtw(value) ? [HISTORICAL_OTW_EXCLUSION] : [];
}
