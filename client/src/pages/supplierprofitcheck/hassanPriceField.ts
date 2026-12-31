import type { usePartnerName } from "@/hooks/usePartnerName";
import { supplierprofitcheckText } from "@/i18n/catalog/supplierprofitcheck";
import type { ComputedRow } from "./types";

/** Price agreed with the supplier. */
export const hassanPriceField = (
  row: ComputedRow,
  formatDisplayUsd: (
    amount: number | string | null | undefined,
    minimumFractionDigits?: number,
    maximumFractionDigits?: number
  ) => string,
  partner: ReturnType<typeof usePartnerName>
) => ({
  label: supplierprofitcheckText("supplierprofitcheck.hassanPrice", partner),
  value: row.configPrice > 0 ? formatDisplayUsd(row.configPrice, 2) : "—",
  numeric: true,
});
