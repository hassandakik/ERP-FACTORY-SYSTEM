/**
 * Pure helpers and lookup tables for the TransactionJournal page.
 *
 * Extracted from TransactionJournal.tsx during the Phase 4 god-file split.
 */
import { tonePillClass, type ColorTone } from "@/lib/statusColors";
import type { StatTone } from "@/components/StatCard";
import { formatNumber } from "@/lib/format/numbers";

export function formatAmount(val: string | null | undefined) {
  if (!val) return "—";
  const n = parseFloat(val);
  if (isNaN(n) || n === 0) return "—";
  return formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const COMPANY_TONES: readonly ColorTone[] = ["sky", "violet", "emerald", "amber", "pink", "teal"];

export function companyColor(id: number) {
  return tonePillClass(COMPANY_TONES[id % COMPANY_TONES.length]);
}

/** The colour `companyColor` shows (the theme turns violet into its blue), for the company's card. */
const COMPANY_CARD_TONES: readonly StatTone[] = ["info", "primary", "success", "warning", "chart-5", "info"];

export function companyCardTone(id: number): StatTone {
  return COMPANY_CARD_TONES[id % COMPANY_CARD_TONES.length];
}
