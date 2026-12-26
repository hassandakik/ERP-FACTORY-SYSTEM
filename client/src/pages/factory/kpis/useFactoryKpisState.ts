import { activeTabSheet } from "./kpiExportSheet";
import type { UseQueryResult } from "@tanstack/react-query";
// Extracted from ./FactoryKpis.tsx
import { useState } from "react";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import { useQuery } from "@tanstack/react-query";
import { useDateFormat } from "@/contexts/DateFormatContext";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { isFactoryHubAccessReady } from "../FactoryHubAccessState";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
const KPI_TABS = ["daily", "workers", "mixes"] as const;
export type KpiTab = (typeof KPI_TABS)[number];

interface KpiSettings {
  companyId: number;
  kpisTabWorkerPerformanceEnabled?: boolean;
  kpisTabMixEfficiencyEnabled?: boolean;
}

export interface DailyProduction {
  date: string;
  balesProduced: number;
  kgPressed: number;
  wasteKg: number;
}

export interface WorkerPerformance {
  workerName: string;
  balesCount: number;
  totalKg: number;
}

export interface MixEfficiency {
  mixBatchId: number | string;
  totalInputKg: number;
  totalOutputKg: number;
  wasteKg: number;
  wastePct: number;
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
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { selectedCompany } = useCompany();
  const { formatDisplayDate } = useDateFormat();
  const [period, setPeriod] = useState(getDefaultDateRange);
  const { fromDate: from, toDate: to } = period;

  const settingsQuery = useQuery<KpiSettings>({
    queryKey: companyQueryKey(API.factory.settings.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const response = await fetch(API.factory.settings.path);
      if (!response.ok) throw new Error(t("factory-production.failedToLoadFactory"));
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
  const { settingsUnresolved, settingsError, showWorkers, showMixes } = resolveSettingsStatus(
    permitsWorkers,
    permitsMixes,
    settingsReady,
    settingsQuery,
    settings
  );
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
      if (!res.ok) throw new Error(t("factory-production.failedToLoadDaily3"));
      return res.json();
    },
    enabled: showDaily && Boolean(selectedCompany?.id),
  });

  const workersQuery = useQuery<WorkerPerformance[]>({
    queryKey: companyQueryKey("/api/factory/kpis/workers", selectedCompany?.id, from, to),
    queryFn: async () => {
      const res = await fetch(`/api/factory/kpis/workers?from=${from}&to=${to}`);
      if (!res.ok) throw new Error(t("factory-production.failedToLoadWorker2"));
      return res.json();
    },
    enabled: showWorkers && Boolean(selectedCompany?.id),
  });

  const mixesQuery = useQuery<MixEfficiency[]>({
    queryKey: companyQueryKey("/api/factory/kpis/mixes", selectedCompany?.id, from, to),
    queryFn: async () => {
      const res = await fetch(`/api/factory/kpis/mixes?from=${from}&to=${to}`);
      if (!res.ok) throw new Error(t("factory-production.failedToLoadMix"));
      return res.json();
    },
    enabled: showMixes && Boolean(selectedCompany?.id),
  });
  const exportSheet = activeTabSheet({
    activeTab,
    daily: dailyQuery.data,
    workers: workersQuery.data,
    mixes: mixesQuery.data,
    formatDisplayDate,
  });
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
