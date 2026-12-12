export interface LedgerVoucherDateRange {
  startDate: string;
  endDate: string;
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** An explicit pair is authoritative; legacy links with no dates use the routed month. */
export function ledgerVoucherDateRange(
  year: number,
  month: number,
  startDate: unknown,
  endDate: unknown
): LedgerVoucherDateRange | null {
  if (!Number.isInteger(year) || year < 1000 || year > 9999 || !Number.isInteger(month) || month < 1 || month > 12) {
    return null;
  }
  if (startDate === undefined && endDate === undefined) {
    const prefix = `${year}-${String(month).padStart(2, "0")}`;
    return {
      startDate: `${prefix}-01`,
      endDate: `${prefix}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`,
    };
  }
  if (!isCalendarDate(startDate) || !isCalendarDate(endDate) || startDate > endDate) return null;
  return { startDate, endDate };
}
