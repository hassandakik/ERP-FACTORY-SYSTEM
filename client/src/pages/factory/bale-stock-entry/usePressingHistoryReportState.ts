// Extracted from ./PressingHistoryReport.tsx to keep that module under the source-size cap.
import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import type { PressingReportColumn, PressingReportFilters } from "@shared/pressingReportContracts";
import {
  fetchPressingReport,
  fetchCompletePressingReport,
  type PressingCondensedRow,
  type PressingDetailRow,
  pressingKpiWorkers,
  type PressingReportOptions,
} from "../pressing-scanner/pressingReportClient";
import { pressingHourlyKpiTotals, type PressingHourlySnapshot } from "../pressing-scanner/pressingHourlyKpi";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { translatePressingUiText } from "@/i18n/pressingUiTranslations";
import { formatNumber } from "@/lib/format/numbers";

export const ROOT = "/api/factory/pressing-machines/report";

export const DETAIL_COLUMNS: PressingReportColumn[] = [
  "referenceNumber",
  "articleCode",
  "productName",
  "weightKg",
  "operatorName",
  "confirmedAt",
];

export const today = () => {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join(
    "-"
  );
};

export const formatError = (error: unknown) =>
  error instanceof Error ? error.message : "Could not load pressing scans";

export const countText = (value: number | string | null | undefined) => Number(value || 0).toLocaleString();

export const kgText = (value: number | string | null | undefined) =>
  formatNumber(Number(value || 0), { maximumFractionDigits: 3 });

export const workerName = (name: string | null | undefined) => name?.trim() || "Display name not set";

export function usePressingHistoryReportState({
  active,
  companyId,
  userId,
  simpleMode = false,
}: {
  active: boolean;
  companyId: number;
  userId: string;
  simpleMode?: boolean;
}) {
  const { toast } = useToast();
  const { language } = useApplicationLanguage();
  const t = (key: Parameters<typeof translatePressingUiText>[0]) => translatePressingUiText(key, language);
  const [filters, setFilters] = useState<PressingReportFilters>({
    from: simpleMode ? undefined : today(),
    to: simpleMode ? undefined : today(),
    status: "active",
    mode: "condensed",
    page: 1,
    limit: 50,
  });
  const [search, setSearch] = useState("");
  const [headerScope, setHeaderScope] = useState({ companyId, userId, mode: filters.mode, value: "" });
  const headerFilters =
    headerScope.companyId === companyId && headerScope.userId === userId && headerScope.mode === filters.mode
      ? headerScope.value
      : "";
  const setHeaderFilters = (value: string) => {
    setHeaderScope({ companyId, userId, mode: filters.mode, value });
    setFilters((current) => ({ ...current, page: 1 }));
  };
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showCorrections, setShowCorrections] = useState(false);
  const [initialDate, setInitialDate] = useState(false);
  const [hourlyDay, setHourlyDay] = useState("");
  const [hourlySnapshot, setHourlySnapshot] = useState<{ companyId: number; data?: PressingHourlySnapshot } | null>(
    null
  );
  const onHourlyData = useCallback((data: PressingHourlySnapshot | undefined, sourceCompanyId: number) => {
    setHourlySnapshot({ companyId: sourceCompanyId, data });
  }, []);
  const hasInvalidPeriod = () => invalidPressingPeriod(filters);
  const { options, key, invalidDates } = usePressingOptions(hasInvalidPeriod, companyId, userId, active);
  useEffect(() => {
    const day = options.data?.serverToday;
    if (simpleMode || !day || initialDate) return;
    setInitialDate(true);
    setFilters((current) => ({ ...current, from: day, to: day, page: 1 }));
  }, [options.data?.serverToday, initialDate, simpleMode]);
  useEffect(() => {
    if (options.data?.serverToday) setHourlyDay(options.data.serverToday);
  }, [companyId, options.data?.serverToday]);

  const { baseReport, history } = useReportQueries(
    key,
    filters,
    active,
    invalidDates,
    historyExpanded,
    companyId,
    headerFilters
  );
  const fullReport = history.isError || invalidDates ? undefined : history.data;
  const actualPage = Math.min(filters.page, Math.max(1, Math.ceil((fullReport?.total ?? 0) / filters.limit)));
  const report = historyExpanded
    ? {
        ...history,
        data: fullReport
          ? {
              ...fullReport,
              page: actualPage,
              rows: fullReport.rows.slice((actualPage - 1) * filters.limit, actualPage * filters.limit),
            }
          : undefined,
      }
    : baseReport;
  useEffect(() => {
    if (historyExpanded && fullReport && actualPage !== filters.page)
      setFilters((current) => ({ ...current, page: actualPage }));
  }, [historyExpanded, fullReport, actualPage, filters.page]);
  const update = (value: Partial<PressingReportFilters>) => {
    if (value.mode && value.mode !== filters.mode) setHeaderScope({ companyId, userId, mode: value.mode, value: "" });
    setFilters((current) => ({ ...current, ...value, asOf: undefined, page: 1 }));
  };
  const canSeeEveryone = options.data?.canViewAll === true;
  const canCorrect = options.data?.canCorrect === true;
  const productionDay = hourlyDay || options.data?.serverToday;
  // Keep the worker scoreboard independent. Supervisors also need to see
  // confirmed scans made by admin and other non-scoreboard accounts.
  const allConfirmed = useAllConfirmed(companyId, userId, productionDay, active, simpleMode, canSeeEveryone);
  const summary = report.data?.summary;
  const kpiSummary = baseReport.data?.overview || baseReport.data?.summary;
  // The four daily KPI cards are the sum of the exact same 07:00–17:00
  // server-confirmed hourly rows displayed underneath, for the same Beirut date.
  // History filters below remain independent and can cover larger periods.
  const sameHourlyDay =
    hourlySnapshot?.companyId === companyId && hourlySnapshot.data?.day === (hourlyDay || options.data?.serverToday);
  const byOperator = simpleMode
    ? kpiSummary?.byOperator || []
    : pressingHourlyKpiTotals(sameHourlyDay ? hourlySnapshot?.data : undefined);
  const detail = (report.data?.rows || []).filter((row): row is PressingDetailRow => "id" in row);
  const condensed = (report.data?.rows || []).filter((row): row is PressingCondensedRow => !("id" in row));
  const pageCount = Math.max(1, Math.ceil((report.data?.total || 0) / filters.limit));
  const operators = options.data?.operators || [];
  const weightOptions = options.data?.weightsKg || [];

  // The account login identifies the worker; the visible KPI title is the
  // current Factory profile display name, not P1/P2/P3.
  const workers = pressingKpiWorkers(operators, byOperator);

  const allWorkerBales = workers.reduce((sum, worker) => sum + worker.bales, 0);
  const allWorkerKg = workers.reduce((sum, worker) => sum + worker.kg, 0);

  const selectWorker = (selectedId?: string) =>
    update({
      userId: filters.userId === selectedId ? undefined : selectedId,
    });
  const reportFilters = { filters, headerFilters, setHeaderFilters, search, setFilters, setSearch };
  return {
    active,
    allConfirmed,
    allWorkerBales,
    allWorkerKg,
    canCorrect,
    canSeeEveryone,
    companyId,
    condensed,
    detail,
    exporting,
    ...reportFilters,
    fullReport,
    historyExpanded,
    hourlyDay,
    invalidDates,
    key,
    onHourlyData,
    operators,
    options,
    pageCount,
    report,
    sameHourlyDay,
    selectWorker,
    setExporting,
    setHistoryExpanded,
    setHourlyDay,
    setShowCorrections,
    showCorrections,
    simpleMode,
    summary,
    t,
    toast,
    update,
    userId,
    weightOptions,
    workers,
  };
}

function usePressingOptions(hasInvalidPeriod: () => boolean, companyId: number, userId: string, active: boolean) {
  const invalidDates = hasInvalidPeriod();
  const key = [ROOT, "data", companyId, userId];

  const options = useQuery<PressingReportOptions>({
    queryKey: [ROOT, "options", companyId, userId],
    enabled: active,
    queryFn: async () => {
      const response = await fetch(ROOT + "/options", { credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error("Could not load pressing filter options");
      return response.json();
    },
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  });
  return { options, key, invalidDates };
}

function useAllConfirmed(
  companyId: number,
  userId: string,
  productionDay: string | undefined,
  active: boolean,
  simpleMode: boolean,
  canSeeEveryone: boolean
) {
  return useQuery({
    queryKey: [ROOT, "all-confirmed", companyId, userId, productionDay],
    enabled: active && !simpleMode && canSeeEveryone && !!productionDay,
    queryFn: () =>
      fetchPressingReport({
        from: productionDay,
        to: productionDay,
        fromTime: "07:00",
        toTime: "16:59",
        status: "active",
        mode: "condensed",
        page: 1,
        limit: 1,
      }),
    staleTime: 0,
    refetchInterval: active ? 30000 : false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
}
function useReportQueries(
  key: readonly unknown[],
  filters: PressingReportFilters,
  active: boolean,
  invalidDates: boolean,
  historyExpanded: boolean,
  companyId: number,
  headerFilters: Parameters<typeof fetchCompletePressingReport>[2]
) {
  const baseReport = useQuery({
    queryKey: [...key, { ...filters, page: 1 }],
    enabled: active && !invalidDates,
    queryFn: () => fetchPressingReport({ ...filters, page: 1 }),
    staleTime: 0,
    refetchInterval: active ? 30000 : false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
  const history = useQuery({
    queryKey: [...key, "complete-history", { ...filters, page: 1 }, headerFilters],
    enabled: active && historyExpanded && !invalidDates,
    queryFn: ({ signal }) => fetchCompletePressingReport(filters, companyId, headerFilters, signal),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  return { baseReport, history };
}

function invalidPressingPeriod(filters: PressingReportFilters) {
  return Boolean(
    filters.from &&
    filters.to &&
    (filters.from > filters.to ||
      (filters.from === filters.to && !!filters.fromTime && !!filters.toTime && filters.fromTime > filters.toTime))
  );
}
