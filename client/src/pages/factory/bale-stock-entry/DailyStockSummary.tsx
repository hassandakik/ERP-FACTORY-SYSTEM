import { useQuery } from "@tanstack/react-query";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { translatePressingUiText } from "@/i18n/pressingUiTranslations";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { ErrorState } from "@/components/ui/page-state";
import { DailyStockSummaryView, summarizeDailyStockRows } from "./DailyStockSummaryView";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";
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

async function loadDailySummary(date: string): Promise<DailyStockSummaryRow[]> {
  const response = await fetch(`/api/factory/bales/daily-summary?date=${date}`, { credentials: "include" });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "message" in payload
        ? String(
            (payload as { message?: unknown }).message || factoryProductionText("factory-production.failedToLoadDaily")
          )
        : factoryProductionText("factory-production.failedToLoadDaily");
    throw new Error(message);
  }
  return normalizeDailySummaryRows(payload);
}

export function DailyStockSummary({ date }: { date: string }) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  const { language } = useApplicationLanguage();
  const t = (key: Parameters<typeof translatePressingUiText>[0]) => translatePressingUiText(key, language);
  const todayStr = toIsoLocalDate(new Date());

  const summary = useQuery<DailyStockSummaryRow[]>({
    queryKey: companyQueryKey("/api/factory/bales/daily-summary", useCompany().selectedCompany?.id, date),
    queryFn: () => loadDailySummary(date),
    staleTime: 30000,
  });

  // Zero bales must mean nothing was produced, never that the figures did not load.
  if (summary.isError && !summary.data)
    return (
      <ErrorState
        description={summary.error.message}
        actionLabel={mt("factory-production.tryAgain")}
        onAction={() => void summary.refetch()}
      />
    );
  const totals = summarizeDailyStockRows(normalizeDailySummaryRows(summary.data));
  return <DailyStockSummaryView isToday={date === todayStr} totals={totals} t={t} />;
}
