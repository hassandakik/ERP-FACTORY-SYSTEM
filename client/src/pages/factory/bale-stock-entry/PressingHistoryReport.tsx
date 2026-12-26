import { ErrorText } from "@/components/error-help/ErrorText";
import { ChevronDown, ChevronUp, Download, LayoutList, PackageCheck, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { queryClient } from "@/lib/queryClient";
import { type PressingReportColumn } from "@shared/pressingReportContracts";
import { exportPressingReport } from "../pressing-scanner/pressingReportClient";
import PressingHourlyTargets from "./PressingHourlyTargets";
import {
  DETAIL_COLUMNS,
  ROOT,
  countText,
  formatError,
  kgText,
  usePressingHistoryReportState,
} from "./usePressingHistoryReportState";
import { PressingHistoryReportSection } from "./PressingHistoryReportSection";
import { PressingHistoryReportPressingReportFilters } from "./PressingHistoryReportPressingReportFilters";
import { PressingHistoryReportContent } from "./PressingHistoryReportContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  factoryProductionCatalog,
  factoryProductionText,
  FactoryProductionMessage,
} from "@/i18n/catalog/factory-production";
const SUMMARY_COLUMNS: PressingReportColumn[] = [
  "productionDate",
  "operatorName",
  "productName",
  "bales",
  "weightKg",
  "firstScanAt",
  "lastScanAt",
];

export default function PressingHistoryReport(props: {
  active: boolean;
  companyId: number;
  userId: string;
  simpleMode?: boolean;
}) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factoryProductionCatalog);
  const model = usePressingHistoryReportState(props);
  async function excel() {
    if (model.exporting || model.invalidDates || !model.fullReport || model.report.isFetching) return;
    model.setExporting(true);
    try {
      await exportPressingReport(
        model.filters,
        model.filters.mode === "condensed" ? SUMMARY_COLUMNS : DETAIL_COLUMNS,
        undefined,
        model.fullReport
      );
      model.toast({
        title: mt("factory-production.pressingScansExported"),
        description: mt("factory-production.excelIncludesEveryMatching"),
      });
    } catch (error) {
      model.toast({
        title: mt("factory-production.exportFailed"),
        description: formatError(error),
        variant: "destructive",
      });
    } finally {
      model.setExporting(false);
    }
  }

  const renderLayoutList = () => (
    <div className="flex flex-wrap items-center justify-between gap-2 p-3 sm:p-4">
      <ScannedItemsButton model={model} />
      {model.historyExpanded && !model.simpleMode && (
        <Button
          size="sm"
          variant="outline"
          disabled={model.exporting || model.invalidDates || !model.fullReport || model.report.isFetching}
          onClick={() => void excel()}
        >
          <Download className="me-1.5 h-4 w-4" />
          {model.exporting ? mt("factory-production.exporting") : mt("factory-production.exportExcel")}
        </Button>
      )}
    </div>
  );
  return (
    <section className="min-w-0 space-y-4" data-testid="pressing-history-report">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="rounded-xl border border-success-soft-border bg-success-soft p-2.5 text-success-soft-foreground">
            <PackageCheck className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold tracking-tight">{mt("factory-production.pressingOverview")}</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {model.simpleMode
                ? mt("factory-production.confirmedItemsAndKg")
                : mt("factory-production.confirmedScans0700", {
                    hourlyDay: String(
                      model.hourlyDay || model.options.data?.serverToday || mt("factory-production.today")
                    ),
                  })}
              {hourlyDaySeparator(model)}
            </p>
          </div>
        </div>
        {buildSimpleMode({
          simpleMode: model.simpleMode,
          report: model.report,
          key: model.key,
          allConfirmed: model.allConfirmed,
          companyId: model.companyId,
          userId: model.userId,
        })}
      </div>

      <PressingHistoryReportContent
        allWorkerBales={model.allWorkerBales}
        allWorkerKg={model.allWorkerKg}
        canSeeEveryone={model.canSeeEveryone}
        filters={model.filters}
        selectWorker={model.selectWorker}
        t={model.t}
        update={model.update}
        workers={model.workers}
      />

      {!model.simpleMode && model.canSeeEveryone && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-4 py-3"
          data-testid="pressing-all-confirmed-scans"
        >
          <div>
            <div className="font-semibold">{mt("factory-production.allConfirmedScansIncluding")}</div>
            <div className="text-xs text-muted-foreground">{mt("factory-production.t07001700")}</div>
          </div>
          {model.allConfirmed.isError ? (
            <ErrorText role="alert" className="text-sm text-destructive">
              {mt("factory-production.unableToLoadScan")}
            </ErrorText>
          ) : model.allConfirmed.data ? (
            <strong className="text-lg tabular-nums">
              {mtNode("factory-production.itemsKg", {
                countText: countText(model.allConfirmed.data.summary.totalBales),
                kgText: kgText(model.allConfirmed.data.summary.totalKg),
              })}
            </strong>
          ) : (
            <span className="text-sm text-muted-foreground">{mt("factory-production.updatingTotals")}</span>
          )}
        </div>
      )}

      {!model.simpleMode && model.canSeeEveryone && (
        <PressingHourlyTargets
          active={model.active}
          companyId={model.companyId}
          serverToday={model.options.data?.serverToday}
          selectedDay={model.hourlyDay}
          onDayChange={model.setHourlyDay}
          onDataChange={model.onHourlyData}
        />
      )}

      {!model.simpleMode && (
        <PressingHistoryReportPressingReportFilters
          navigationActive={model.active}
          canSeeEveryone={model.canSeeEveryone}
          filters={model.filters}
          invalidDates={model.invalidDates}
          operators={model.operators}
          options={model.options}
          search={model.search}
          setSearch={model.setSearch}
          summary={model.summary}
          update={model.update}
          weightOptions={model.weightOptions}
        />
      )}
      <div className="overflow-hidden rounded-xl border bg-card shadow-sm" data-testid="pressing-history-collapsible">
        {renderLayoutList()}

        {model.historyExpanded && (
          <PressingHistoryReportSection
            canCorrect={model.canCorrect}
            companyId={model.companyId}
            condensed={model.condensed}
            detail={model.detail}
            filters={model.filters}
            headerFilters={model.headerFilters}
            setHeaderFilters={model.setHeaderFilters}
            pageCount={model.pageCount}
            report={model.report}
            setFilters={model.setFilters}
            setShowCorrections={model.setShowCorrections}
            showCorrections={model.showCorrections}
            simpleMode={model.simpleMode}
            update={model.update}
            userId={model.userId}
          />
        )}
      </div>
    </section>
  );
}

function buildSimpleMode({
  simpleMode,
  report,
  key,
  allConfirmed,
  companyId,
  userId,
}: {
  simpleMode: boolean;
  report: ReturnType<typeof usePressingHistoryReportState>["report"];
  key: ReturnType<typeof usePressingHistoryReportState>["key"];
  allConfirmed: ReturnType<typeof usePressingHistoryReportState>["allConfirmed"];
  companyId: number;
  userId: string;
}) {
  return (
    !simpleMode && (
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-9 rounded-lg"
        disabled={report.isFetching}
        onClick={() => {
          void queryClient.invalidateQueries({ queryKey: key });
          void allConfirmed.refetch();
          void queryClient.invalidateQueries({ queryKey: [ROOT, "options", companyId, userId] });
          void queryClient.invalidateQueries({
            queryKey: ["/api/factory/pressing-machines/report/hourly-targets", companyId],
          });
        }}
      >
        <RefreshCw className={"me-1.5 h-4 w-4 " + (report.isFetching ? "animate-spin" : "")} />
        <FactoryProductionMessage k="factory-production.refresh" />
      </Button>
    )
  );
}

function renderHistoryChevron(model: { historyExpanded: boolean }) {
  return model.historyExpanded ? (
    <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
  ) : (
    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
  );
}

function hourlyDaySeparator(model: { simpleMode: boolean; sameHourlyDay: boolean }) {
  return !model.simpleMode && !model.sameHourlyDay && ` ${factoryProductionText("factory-production.updatingTotals2")}`;
}

function ScannedItemsButton({ model }: { model: ReturnType<typeof usePressingHistoryReportState> }) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  return (
    <button
      type="button"
      className="flex min-w-0 flex-1 items-center gap-3 text-start"
      aria-expanded={model.historyExpanded}
      aria-controls="pressing-history-content"
      onClick={() => model.setHistoryExpanded((value) => !value)}
    >
      <span className="rounded-lg bg-muted p-2">
        <LayoutList className="h-4 w-4 text-muted-foreground" />
      </span>
      <span className="min-w-0">
        <span className="block font-semibold">{mt("factory-production.scannedItems")}</span>
        <span className="block text-xs text-muted-foreground">
          {countText(model.report.data?.total)}{" "}
          {model.filters.mode === "condensed" ? mt("factory-production.groups") : mt("factory-production.scans")} ·{" "}
          {model.historyExpanded
            ? mt("factory-production.collapseHistory")
            : mt("factory-production.openHistoryToView")}
        </span>
      </span>
      {renderHistoryChevron(model)}
    </button>
  );
}
