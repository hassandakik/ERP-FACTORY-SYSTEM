// Match the posting engine's identities, not voucher narration.
const HISTORICAL_OTW_EXCLUSION = `NOT EXISTS (
  SELECT 1 FROM accounting_posting_requests otw
  WHERE otw.company_id = v.company_id AND otw.voucher_id = v.id
    AND otw.source_type IN (
      'properties-historical-otw-destination',
      'properties-historical-otw-source-po',
      'properties-historical-otw-sale',
      'properties-historical-otw-cost',
      'properties-historical-otw-release-old-purchases',
      'properties-historical-otw-release-old-git'
    )
)`;

export function shouldHideDaybookHistoricalOtw(value: unknown): boolean {
  return value === "1";
}

export function daybookHistoricalOtwFilter(value: unknown): string[] {
  return shouldHideDaybookHistoricalOtw(value) ? [HISTORICAL_OTW_EXCLUSION] : [];
}
