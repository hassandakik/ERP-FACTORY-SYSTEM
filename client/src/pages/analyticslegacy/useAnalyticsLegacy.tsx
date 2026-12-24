import { useAnalyticsLegacySalesData } from "./useAnalyticsLegacySalesData";
import { useAnalyticsLegacyProfitAndLoss } from "./useAnalyticsLegacyProfitAndLoss";
import { useAnalyticsLegacyAccountGroups } from "./useAnalyticsLegacyAccountGroups";

/**
 * State, queries and derived values for the legacy Analytics page.
 *
 * Extracted so the page is a layout shell and each section panel is its own
 * file. Panels take this hook's return as one prop typed via ReturnType, which
 * avoids both a hand-maintained props interface that drifts and the
 * `props: any` shortcut that the no-type-escapes rule forbids.
 */
export function useAnalyticsLegacy() {
  const filters = useAnalyticsLegacySalesData();
  const reports = useAnalyticsLegacyProfitAndLoss(filters);
  const accountGroups = useAnalyticsLegacyAccountGroups(filters);
  return { ...filters, ...reports, ...accountGroups };
}

export type AnalyticsLegacyState = ReturnType<typeof useAnalyticsLegacy>;
