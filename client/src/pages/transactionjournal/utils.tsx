/**
 * Pure helpers and lookup tables for the TransactionJournal page.
 *
 * Extracted from TransactionJournal.tsx during the Phase 4 god-file split.
 */
import { format } from "date-fns";
import { formatNumber } from "@/lib/format/numbers";

export function formatAmount(val: string | null | undefined) {
  if (!val) return "—";
  const n = parseFloat(val);
  if (isNaN(n) || n === 0) return "—";
  return formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtDate(d: string) {
  try {
    return format(new Date(d), "dd MMM yyyy");
  } catch {
    return d;
  }
}

export const COMPANY_COLORS = [
  "bg-sky-100     text-sky-800     dark:bg-sky-900/30     dark:text-sky-300",
  "bg-violet-100  text-violet-800  dark:bg-violet-900/30  dark:text-violet-300",
  "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300",
  "bg-amber-100   text-amber-800   dark:bg-amber-900/30   dark:text-amber-300",
  "bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-900/30 dark:text-fuchsia-300",
  "bg-teal-100    text-teal-800    dark:bg-teal-900/30    dark:text-teal-300",
];

export function companyColor(id: number) {
  return COMPANY_COLORS[id % COMPANY_COLORS.length];
}

// ─── Main Component ────────────────────────────────────────────────────────────
