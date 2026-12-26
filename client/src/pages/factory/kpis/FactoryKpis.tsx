import type { MixEfficiency } from "@/pages/factory/kpis/useFactoryKpisState";
import type { WorkerPerformance } from "@/pages/factory/kpis/useFactoryKpisState";
import type { DataTableColumn } from "@/components/ui/data-table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { RestrictedTabsState } from "@/components/RestrictedTabsState";
import { FactoryHubAccessState } from "../FactoryHubAccessState";
import { useFactoryKpisState } from "./useFactoryKpisState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  factoryProductionCatalog,
  factoryProductionText,
  FactoryProductionMessage,
} from "@/i18n/catalog/factory-production";

function getWasteColor(percent: number): string {
  if (percent > 10) return "text-destructive-soft-foreground";
  if (percent >= 5) return "text-warning-soft-foreground";
  return "text-success-soft-foreground";
}

const FACTORY_KPIS_KPIS_COLUMNS: DataTableColumn<WorkerPerformance>[] = [
  {
    id: "number",
    header: "#",
    get label() {
      return factoryProductionText("factory-production.rank");
    },
    phone: "field",
    cell: (_worker, idx) => <Badge variant="outline">{idx + 1}</Badge>,
  },
  {
    id: "workerName",
    header: <FactoryProductionMessage k="factory-production.workerName" />,
    className: "font-medium",
    phone: "title",
    cell: (worker) => worker.workerName,
  },
  {
    id: "balesCount",
    header: <FactoryProductionMessage k="factory-production.balesCount" />,
    className: "font-mono",
    cell: (worker) => worker.balesCount,
  },
  {
    id: "totalKg",
    header: <FactoryProductionMessage k="factory-production.totalKg" />,
    className: "font-mono",
    cell: (worker) => worker.totalKg,
  },
];

const KPIS_COLUMNS: DataTableColumn<MixEfficiency>[] = [
  {
    id: "mixBatchId",
    header: <FactoryProductionMessage k="factory-production.mixBatchId" />,
    className: "font-mono",
    cell: (mix) => mix.mixBatchId,
  },
  {
    id: "totalInputKg",
    header: <FactoryProductionMessage k="factory-production.totalInputKg" />,
    className: "font-mono",
    cell: (mix) => mix.totalInputKg,
  },
  {
    id: "totalOutputKg",
    header: <FactoryProductionMessage k="factory-production.totalOutputKg" />,
    className: "font-mono",
    cell: (mix) => mix.totalOutputKg,
  },
  {
    id: "wasteKg",
    header: <FactoryProductionMessage k="factory-production.wasteKg" />,
    className: "font-mono",
    cell: (mix) => mix.wasteKg,
  },
  {
    id: "wastePercent",
    header: <FactoryProductionMessage k="factory-production.waste2" />,
    className: (mix) => `font-mono font-medium ${getWasteColor(mix.wastePct ?? 0)}`,
    cellProps: (_mix, idx) => ({ "data-testid": `text-waste-percent-${idx}` }),
    cell: (mix) => <>{(mix.wastePct ?? 0).toFixed(1)}%</>,
  },
];

export default function FactoryKpis() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const {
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
    accessReady,
    accessQuery,
    settingsQuery,
    settingsUnresolved,
    settingsError,
    companyId,
    dailyQuery,
    workersQuery,
    mixesQuery,
    exportSheet,
  } = useFactoryKpisState();
  const renderMixesTab = () =>
    showMixes && (
      <TabsContent value="mixes">
        <Card>
          <CardHeader>
            <CardTitle>{t("factory-production.mixEfficiency")}</CardTitle>
          </CardHeader>
          <CardContent>
            {mixesQuery.isLoading ? (
              <LoadingState title={t("factory-production.loadingMixEfficiency")} data-testid="loading-spinner" />
            ) : mixesQuery.isError && !mixesQuery.data ? (
              <ErrorState onAction={() => void mixesQuery.refetch()} actionLabel={t("factory-production.tryAgain")} />
            ) : !Array.isArray(mixesQuery.data) || mixesQuery.data.length === 0 ? (
              <EmptyState title={t("factory-production.noMixEfficiencyData")} data-testid="text-no-data" />
            ) : (
              <div className="table-responsive">
                <DataTable
                  columns={KPIS_COLUMNS}
                  rows={mixesQuery.data}
                  rowKey={(mix, idx) => mix.mixBatchId ?? idx}
                  rowProps={(_mix, idx) => ({ "data-testid": `row-mix-${idx}` })}
                  data-testid="kpi-mix-batches-table"
                />
              </div>
            )}
          </CardContent>
        </Card>
      </TabsContent>
    );
  const renderWorkersTab = () =>
    showWorkers && (
      <TabsContent value="workers">
        <Card>
          <CardHeader>
            <CardTitle>{t("factory-production.workerPerformance")}</CardTitle>
          </CardHeader>
          <CardContent>
            {workersQuery.isLoading ? (
              <LoadingState title={t("factory-production.loadingWorkerPerformance")} data-testid="loading-spinner" />
            ) : workersQuery.isError && !workersQuery.data ? (
              <ErrorState onAction={() => void workersQuery.refetch()} actionLabel={t("factory-production.tryAgain")} />
            ) : !Array.isArray(workersQuery.data) || workersQuery.data.length === 0 ? (
              <EmptyState title={t("factory-production.noWorkerPerformanceData")} data-testid="text-no-data" />
            ) : (
              <div className="table-responsive">
                <DataTable
                  columns={FACTORY_KPIS_KPIS_COLUMNS}
                  rows={workersQuery.data}
                  rowKey={(worker, idx) => worker.workerName ?? idx}
                  rowProps={(_worker, idx) => ({ "data-testid": `row-worker-${idx}` })}
                  data-testid="kpi-workers-table"
                />
              </div>
            )}
          </CardContent>
        </Card>
      </TabsContent>
    );
  const renderDailyProduction = () =>
    dailyQuery.isLoading ? (
      <LoadingState title={t("factory-production.loadingDailyProduction")} data-testid="loading-spinner" />
    ) : dailyQuery.isError && !dailyQuery.data ? (
      <ErrorState onAction={() => void dailyQuery.refetch()} actionLabel={t("factory-production.tryAgain")} />
    ) : !Array.isArray(dailyQuery.data) || dailyQuery.data.length === 0 ? (
      <EmptyState title={t("factory-production.noDailyProductionData")} data-testid="text-no-data" />
    ) : (
      <div className="table-responsive">
        <DataTable
          columns={[
            {
              id: "date",
              header: t("factory-production.date"),
              className: "font-mono text-sm",
              cell: (row) => (row.date ? formatDisplayDate(row.date) : "—"),
            },
            {
              id: "balesProduced",
              header: t("factory-production.balesProduced"),
              className: "font-mono",
              cell: (row) => row.balesProduced,
            },
            {
              id: "kgPressed",
              header: t("factory-production.kgPressed"),
              className: "font-mono",
              cell: (row) => row.kgPressed,
            },
            {
              id: "wasteKg",
              header: t("factory-production.wasteKg"),
              className: "font-mono",
              cell: (row) => row.wasteKg,
            },
          ]}
          rows={dailyQuery.data}
          rowKey={(row, idx) => row.date ?? idx}
          rowProps={(_row, idx) => ({ "data-testid": `row-daily-${idx}` })}
          data-testid="kpi-daily-table"
        />
      </div>
    );
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <PageHeader
            title={t("factory-production.factoryKpis")}
            subtitle={t("factory-production.productionMetricsAndPerformanc")}
          />
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <ReportPeriodFilter value={period} onChange={setPeriod} requireBoundedRange />
          {exportSheet && (
            <RowsExportMenu
              title={t("factory-production.factoryKpis2", { name: String(exportSheet.name) })}
              sheetName={exportSheet.name}
              rows={exportSheet.rows}
              columns={exportSheet.columns}
              period={{ from, to }}
              resource="factory.analytics"
              className="self-end"
            />
          )}
        </div>
      </div>

      {accessReady &&
        settingsUnresolved &&
        (settingsError ? (
          <ErrorState
            title={t("factory-production.factorySettingsCouldNot")}
            actionLabel={t("factory-production.tryAgain")}
            actionPending={settingsQuery.isFetching}
            onAction={() => void settingsQuery.refetch()}
          />
        ) : (
          <LoadingState title={t("factory-production.loadingFactorySettings")} />
        ))}

      {!accessReady ? (
        <FactoryHubAccessState query={accessQuery} companyId={companyId} className="m-0" />
      ) : activeTab ? (
        <Tabs
          value={activeTab}
          onValueChange={(value) => setRequestedTab(value as "daily" | "workers" | "mixes")}
          data-testid="tabs-kpi"
        >
          <TabsList aria-label={t("factory-production.factoryKpiSections")}>
            {showDaily && (
              <TabsTrigger value="daily" data-testid="tab-daily">
                {t("factory-production.dailyProduction")}
              </TabsTrigger>
            )}
            {showWorkers && (
              <TabsTrigger value="workers" data-testid="tab-workers">
                {t("factory-production.workerPerformance")}
              </TabsTrigger>
            )}
            {showMixes && (
              <TabsTrigger value="mixes" data-testid="tab-mixes">
                {t("factory-production.mixEfficiency")}
              </TabsTrigger>
            )}
          </TabsList>

          {showDaily && (
            <TabsContent value="daily">
              <Card>
                <CardHeader>
                  <CardTitle>{t("factory-production.dailyProduction")}</CardTitle>
                </CardHeader>
                <CardContent>{renderDailyProduction()}</CardContent>
              </Card>
            </TabsContent>
          )}

          {renderWorkersTab()}

          {renderMixesTab()}
        </Tabs>
      ) : settingsUnresolved ? null : (
        <RestrictedTabsState />
      )}
    </div>
  );
}
