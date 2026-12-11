import { useQuery } from "@tanstack/react-query";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { translatePressingUiText } from "@/i18n/pressingUiTranslations";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { DailyStockSummaryView, summarizeDailyStockRows } from "./DailyStockSummaryView";

import { toIsoLocalDate } from "@/lib/format/dates";
export { formatDailyNum } from "./DailyStockSummaryView";

export interface DailyStockSummaryRow {
  category?: string | null;
  count?: number | string | null;
  totalKg?: number | string | null;
}

export function normalizeDailySummaryRows(payload: unknown): DailyStockSummaryRow[] {
  if (Array.isArray(payload)) return payload as DailyStockSummaryRow[];

  const nestedRows = payload && typeof payload === "object" ? (payload as { rows?: unknown }).rows : undefined;
  return Array.isArray(nestedRows) ? (nestedRows as DailyStockSummaryRow[]) : [];
}

export function DailyStockSummary({ date }: { date: string }) {
  const { language } = useApplicationLanguage();
  const t = (key: Parameters<typeof translatePressingUiText>[0]) => translatePressingUiText(key, language);
  const todayStr = toIsoLocalDate(new Date());

  const { data: summaryRows = [] } = useQuery<DailyStockSummaryRow[]>({
    queryKey: companyQueryKey("/api/factory/bales/daily-summary", useCompany().selectedCompany?.id, date),
    queryFn: async () => {
      const response = await fetch(`/api/factory/bales/daily-summary?date=${date}`, {
        credentials: "include",
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          payload && typeof payload === "object" && "message" in payload
            ? String((payload as { message?: unknown }).message || "Failed to load daily production summary")
            : "Failed to load daily production summary";
        throw new Error(message);
      }
      return normalizeDailySummaryRows(payload);
    },
    staleTime: 30000,
  });

  const totals = summarizeDailyStockRows(normalizeDailySummaryRows(summaryRows));
  return <DailyStockSummaryView isToday={date === todayStr} totals={totals} t={t} />;
}
