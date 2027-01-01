import { toIsoLocalDate } from "@/lib/format/dates";
import { formatNumber } from "@/lib/format/numbers";
import { getAppDate } from "@/lib/queryClientGetAppDate";

export function fmtAmt(v: string | null): string {
  if (!v) return "";
  const n = parseFloat(v);
  if (isNaN(n) || n === 0) return "";
  return formatNumber(n, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function today(): string {
  return getAppDate();
}

export function monthAgo(): string {
  const d = new Date();
  d.setMonth(d.getMonth() - 3);
  return toIsoLocalDate(d);
}

// ─── Status Badge ─────────────────────────────────────────────────────────────
