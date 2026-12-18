import type { UseQueryResult } from "@tanstack/react-query";
// Extracted from ./FactoryKpis.tsx
import { useState } from "react";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import { useQuery } from "@tanstack/react-query";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { type RowsExportSheet } from "@/components/export/RowsExportMenu";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { isFactoryHubAccessReady } from "../FactoryHubAccessState";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
const KPI_TABS = ["daily", "workers", "mixes"] as const;
type KpiTab = (typeof KPI_TABS)[number];

interface KpiSettings {
  companyId: number;
  kpisTabWorkerPerformanceEnabled?: boolean;
  kpisTabMixEfficiencyEnabled?: boolean;
}

interface DailyProduction {
  date: string;
  balesProduced: number;
  kgPressed: number;
  wasteKg: number;
}

interface WorkerPerformance {
  workerName: string;
  balesCount: number;
  totalKg: number;
}

interface MixEfficiency {
  mixBatchId: number | string;
  totalInputKg: number;
  totalOutputKg: number;
  wasteKg: number;
  wastePercent: number;
}

function getDefaultDateRange(): PeriodFilterValue {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - 30);
  return {
    fromDate: toIsoLocalDate(from),
    toDate: toIsoLocalDate(to),
    preset: "custom",
  };
}

export function useFactoryKpisState() {
  const { selectedCompany } = useCompany();
  const { formatDisplayDate } = useDateFormat();
  const [period, setPeriod] = useState(getDefaultDateRange);
  const { fromDate: from, toDate: to } = period;

  const settingsQuery = useQuery<KpiSettings>({
    queryKey: companyQueryKey(API.factory.settings.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const response = await fetch(API.factory.settings.path);
      if (!response.ok) throw new Error("Failed to load Factory settings");
      return response.json();
    },
    staleTime: 60000,
    // The shared cache can contain an empty fallback from another consumer.
    refetchOnMount: (query) => (query.state.data?.companyId === selectedCompany?.id ? false : "always"),
  });

  const accessQuery = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  const { data: myAccess } = accessQuery;
  const accessReady = isFactoryHubAccessReady(accessQuery, selectedCompany?.id);
  const hiddenTabs =
    accessReady && myAccess?.hasFactoryAccess === true
      ? myAccess.hiddenCostFields
      : ["hide_tab_kpis_daily", "hide_tab_kpis_worker_performance", "hide_tab_kpis_mix_efficiency"];

  const showDaily = !hiddenTabs.includes("hide_tab_kpis_daily");
  const permitsWorkers = !hiddenTabs.includes("hide_tab_kpis_worker_performance");
  const permitsMixes = !hiddenTabs.includes("hide_tab_kpis_mix_efficiency");
  const { data: settings } = settingsQuery;
  const settingsReady =
    settingsQuery.isSuccess && !settingsQuery.isPlaceholderData && settings?.companyId === selectedCompany?.id;
  const { settingsUnresolved, settingsError, showWorkers, showMixes } = resolveSettingsStatus(permitsWorkers, permitsMixes, settingsReady, settingsQuery, settings);
  const visibleTabs = [showDaily ? "daily" : null, showWorkers ? "workers" : null, showMixes ? "mixes" : null].filter(
    (value): value is KpiTab => value !== null
  );
  const [requestedTab, setRequestedTab] = useHubQueryState<KpiTab>({
    key: "tab",
    allowedValues: visibleTabs,
    knownValues: KPI_TABS,
    defaultValue: "daily",
    enabled: accessReady && !settingsUnresolved,
  });
  const activeTab = visibleTabs.includes(requestedTab) ? requestedTab : visibleTabs[0];

  const dailyQuery = useQuery<DailyProduction[]>({
    queryKey: companyQueryKey("/api/factory/kpis/daily", selectedCompany?.id, from, to),
    queryFn: async () => {
      const res = await fetch(`/api/factory/kpis/daily?from=${from}&to=${to}`);
      if (!res.ok) throw new Error("Failed to load daily production");
      return res.json();
    },
    enabled: showDaily && Boolean(selectedCompany?.id),
  });

  const workersQuery = useQuery<WorkerPerformance[]>({
    queryKey: companyQueryKey("/api/factory/kpis/workers", selectedCompany?.id, from, to),
    queryFn: async () => {
      const res = await fetch(`/api/factory/kpis/workers?from=${from}&to=${to}`);
      if (!res.ok) throw new Error("Failed to load worker performance");
      return res.json();
    },
    enabled: showWorkers && Boolean(selectedCompany?.id),
  });

  const mixesQuery = useQuery<MixEfficiency[]>({
    queryKey: companyQueryKey("/api/factory/kpis/mixes", selectedCompany?.id, from, to),
    queryFn: async () => {
      const res = await fetch(`/api/factory/kpis/mixes?from=${from}&to=${to}`);
      if (!res.ok) throw new Error("Failed to load mix efficiency");
      return res.json();
    },
    enabled: showMixes && Boolean(selectedCompany?.id),
  });
  // The open tab's table, exactly as shown, for the Export menu.
  const buildPerformanceSheet = (): RowsExportSheet<unknown> | null => activeTab === "workers"
        ? {
            name: "Worker Performance",
            rows: (workersQuery.data ?? []).map((worker, idx) => ({ ...worker, rank: idx + 1 })),
            columns: [
              { header: "#", value: (row: WorkerPerformance & { rank: number }) => row.rank, type: "number" },
              { header: "Worker Name", value: (row: WorkerPerformance) => row.workerName },
              { header: "Bales Count", value: (row: WorkerPerformance) => row.balesCount, type: "number" },
              { header: "Total KG", value: (row: WorkerPerformance) => row.totalKg, type: "number" },
            ],
          }
        : activeTab === "mixes"
          ? {
              name: "Mix Efficiency",
              rows: mixesQuery.data ?? [],
              columns: [
                { header: "Mix Batch ID", value: (mix: MixEfficiency) => mix.mixBatchId },
                { header: "Total Input KG", value: (mix: MixEfficiency) => mix.totalInputKg, type: "number" },
                { header: "Total Output KG", value: (mix: MixEfficiency) => mix.totalOutputKg, type: "number" },
                { header: "Waste KG", value: (mix: MixEfficiency) => mix.wasteKg, type: "number" },
                { header: "Waste %", value: (mix: MixEfficiency) => `${(mix.wastePercent ?? 0).toFixed(1)}%` },
              ],
            }
          : null;
  const exportSheet: RowsExportSheet<unknown> | null =
    activeTab === "daily"
      ? {
          name: "Daily Production",
          rows: dailyQuery.data ?? [],
          columns: [
            { header: "Date", value: (row: DailyProduction) => (row.date ? formatDisplayDate(row.date) : "—") },
            { header: "Bales Produced", value: (row: DailyProduction) => row.balesProduced, type: "number" },
            { header: "KG Pressed", value: (row: DailyProduction) => row.kgPressed, type: "number" },
            { header: "Waste KG", value: (row: DailyProduction) => row.wasteKg, type: "number" },
          ],
        }
      : buildPerformanceSheet();
  return {
    formatDisplayDate,
    from,
    to,
    period,
    setPeriod,
    setRequestedTab,
    showDaily,
    showWorkers,
    showMixes,
    activeTab,
    accessQuery,
    accessReady,
    settingsQuery,
    settingsUnresolved,
    settingsError,
    companyId: selectedCompany?.id,
    dailyQuery,
    workersQuery,
    mixesQuery,
    exportSheet,
  };
}

function resolveSettingsStatus(
  permitsWorkers: boolean,
  permitsMixes: boolean,
  settingsReady: boolean,
  settingsQuery: UseQueryResult<KpiSettings, Error>,
  settings: KpiSettings | undefined
) {
  const settingsUnresolved = (permitsWorkers || permitsMixes) && !settingsReady;
  const settingsError =
    settingsUnresolved && (settingsQuery.isError || (settingsQuery.isSuccess && !settingsQuery.isFetching));
  const showWorkers = permitsWorkers && settingsReady && settings?.kpisTabWorkerPerformanceEnabled !== false;
  const showMixes = permitsMixes && settingsReady && settings?.kpisTabMixEfficiencyEnabled !== false;
  return { settingsUnresolved, settingsError, showWorkers, showMixes };
}
