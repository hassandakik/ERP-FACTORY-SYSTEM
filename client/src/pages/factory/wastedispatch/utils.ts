import { toIsoLocalDate } from "@/lib/format/dates";
import { formatMoney } from "@/lib/format/money";
/**
 * Pure helpers and lookup tables for the WasteDispatch page.
 *
 * Extracted from WasteDispatch.tsx during the Phase 4 god-file split.
 */

export function fmt(n: number) {
  if (n === 0) return "$0";
  const r = Math.round(n * 100) / 100;
  const places = r % 1 === 0 ? 0 : 2;
  return formatMoney(r, { currency: "USD", minimumFractionDigits: places, maximumFractionDigits: places });
}

export function today() {
  return toIsoLocalDate(new Date());
}
