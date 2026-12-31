import { formatDate } from "@/lib/format/dates";

export function rentalPeriodRange(row: { periodStart?: string | null; periodEnd?: string | null }): string | null {
  return row.periodStart && row.periodEnd
    ? `${formatDate(row.periodStart)} – ${formatDate(row.periodEnd)}`
    : null;
}
