// Extracted from ./RetailStockCount.tsx to keep that module under the source-size cap.
import { formatDateTime } from "@/lib/format";
import { ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { STATUS_LABELS, statusClass, useRetailStockCountState } from "./useRetailStockCountState";
import { PaginationBar } from "@/components/PaginationBar";
import {
  RetailStockCountHistoryFilter,
  reportHistoryFields,
  sessionHistoryFields,
} from "./RetailStockCountHistoryFilters";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";
import { type RetailStockCountSession } from "@/pages/pos/retailTypes";

export { RetailStockCountSection3 } from "./StockCountSessionForm";

export function RetailStockCountSection({
  scanMutation,
  scanRef,
  scanText,
  setScanText,
}: Pick<ReturnType<typeof useRetailStockCountState>, "scanMutation" | "scanRef" | "scanText" | "setScanText">) {
  const { t } = useModuleTranslation(retailCatalog);

  return (
    <form
      className="flex gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const barcode = scanText.trim();
        if (barcode) scanMutation.mutate(barcode);
      }}
    >
      <div className="relative flex-1">
        <ScanLine className="absolute start-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={scanRef}
          autoFocus
          value={scanText}
          onChange={(event) => setScanText(event.target.value)}
          placeholder={t("retail.retailStockCountCardSection.scanABarcodeToAddOne")}
          className="h-11 ps-10"
          data-testid="stock-count-scan"
        />
      </div>
      <MobileBarcodeScanner
        onScan={(code) => scanMutation.mutate(code)}
        disabled={scanMutation.isPending}
        className="h-11 w-11 shrink-0"
      />
      <Button type="submit" disabled={!scanText.trim() || scanMutation.isPending} data-testid="stock-count-scan-submit">
        {t("retail.retailStockCountCardSection.count1")}
      </Button>
    </form>
  );
}

export function RetailStockCountCardSection({
  state,
  exportStockCountCsv,
  exportingCsv,
  report,
  setSelectedId,
}: Pick<
  ReturnType<typeof useRetailStockCountState>,
  "exportStockCountCsv" | "exportingCsv" | "report" | "setSelectedId"
> & { state: ReturnType<typeof useRetailStockCountState> }) {
  const { t } = useModuleTranslation(retailCatalog);

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="text-lg">{t("retail.retailStockCountCardSection.historyVariance")}</CardTitle>
        <ExportButton
          kind="csv"
          size="sm"
          busy={exportingCsv}
          onClick={voidAsync(exportStockCountCsv)}
          data-testid="stock-count-csv"
        />
      </CardHeader>
      <CardContent className="space-y-2">
        <div
          className="flex flex-wrap gap-1"
          role="toolbar"
          aria-label={t("retail.retailStockCountCardSection.stockCountReportColumnControls")}
        >
          {reportHistoryFields.map((field) => (
            <RetailStockCountHistoryFilter key={field} state={state} scope="report" field={field} />
          ))}
        </div>
        {report && <CountTotals report={report} />}
        <DataTable
          columns={[
            { id: "session", header: t("retail.session"), className: "font-medium", cell: (entry) => entry.code },
            {
              id: "status",
              header: t("retail.status"),
              cell: (entry) => (
                <span className={cn("rounded-full px-2 py-0.5 text-xs", statusClass(entry.status))}>
                  {STATUS_LABELS[entry.status] ?? entry.status}
                </span>
              ),
            },
            {
              id: "location",
              header: t("retail.location"),
              cell: (entry) => entry.locationName ?? `#${entry.locationId}`,
            },
            { id: "lines", header: t("retail.lines"), align: "end", cell: (entry) => entry.lineCount },
            { id: "counted", header: t("retail.counted"), align: "end", cell: (entry) => entry.countedLineCount },
            {
              id: "variance",
              header: t("retail.variance"),
              align: "end",
              cell: (entry) => `${entry.varianceQuantityTotal} · ${entry.varianceValueTotal}`,
            },
            {
              id: "finalized",
              header: t("retail.finalized"),
              className: "text-xs text-muted-foreground",
              cell: (entry) => (entry.finalizedAt ? formatDateTime(entry.finalizedAt) : "—"),
            },
          ]}
          rows={report?.sessions ?? []}
          rowKey={(entry) => entry.id}
          onRowClick={(entry) => setSelectedId(entry.id)}
          rowProps={() => ({ "data-no-translate": "" })}
        />
        {state.reportQuery.data && state.reportQuery.data.totalPages > 1 && (
          <PaginationBar
            page={state.reportPage}
            totalPages={state.reportQuery.data.totalPages}
            total={state.reportQuery.data.total}
            pageSize={state.reportQuery.data.pageSize}
            onPageChange={state.setReportPage}
            noun={t("retail.sessions")}
          />
        )}
      </CardContent>
    </Card>
  );
}

function CountTotals({
  report,
}: {
  report: {
    summary: {
      sessionCount: number;
      finalizedCount: number;
      varianceQuantityTotal: number;
      varianceValueTotal: number;
    };
    sessions: RetailStockCountSession[];
  };
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
      <div className="rounded-sm border p-2">
        <div className="text-muted-foreground">{t("retail.retailStockCountCardSection.sessions")}</div>
        <strong>{report.summary.sessionCount}</strong>
      </div>
      <div className="rounded-sm border p-2">
        <div className="text-muted-foreground">{t("retail.retailStockCountCardSection.finalized")}</div>
        <strong>{report.summary.finalizedCount}</strong>
      </div>
      <div className="rounded-sm border p-2">
        <div className="text-muted-foreground">{t("retail.retailStockCountCardSection.netVarianceUnits")}</div>
        <strong>{report.summary.varianceQuantityTotal}</strong>
      </div>
      <div className="rounded-sm border p-2">
        <div className="text-muted-foreground">{t("retail.retailStockCountCardSection.varianceValue")}</div>
        <strong>{report.summary.varianceValueTotal}</strong>
      </div>
    </div>
  );
}

export function RetailStockCountCardSection2({
  state,
  selectedId,
  sessionsQuery,
  setSelectedId,
}: Pick<ReturnType<typeof useRetailStockCountState>, "selectedId" | "sessionsQuery" | "setSelectedId"> & {
  state: ReturnType<typeof useRetailStockCountState>;
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  return (
    <Card className="h-fit">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">{t("retail.retailStockCountCardSection.sessions")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <div
          className="flex flex-wrap gap-1"
          role="toolbar"
          aria-label={t("retail.retailStockCountCardSection.stockCountSessionColumnControls")}
        >
          {sessionHistoryFields.map((field) => (
            <RetailStockCountHistoryFilter key={field} state={state} scope="sessions" field={field} />
          ))}
        </div>
        {(sessionsQuery.data?.items ?? []).map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => setSelectedId(entry.id)}
            className={cn(
              "flex w-full flex-col gap-1 rounded-lg border p-3 text-start text-sm transition hover:bg-muted/40",
              selectedId === entry.id && "border-primary"
            )}
            data-testid="stock-count-session"
          >
            <span className="flex items-center justify-between gap-2">
              <strong data-no-translate>{entry.code}</strong>
              <span className={cn("rounded-full px-2 py-0.5 text-xs", statusClass(entry.status))}>
                {STATUS_LABELS[entry.status] ?? entry.status}
              </span>
            </span>
            <span className="text-xs text-muted-foreground" data-no-translate>
              {entry.locationName ?? `#${entry.locationId}`} · {formatDateTime(entry.createdAt)}
            </span>
            <span className="text-xs text-muted-foreground">
              {tNode("retail.retailStockCountCardSection.countedVariance", {
                countedLineCount: entry.countedLineCount,
                lineCount: entry.lineCount,
                varianceQuantityTotal: entry.varianceQuantityTotal,
              })}
            </span>
          </button>
        ))}
        {!sessionsQuery.isLoading && !(sessionsQuery.data?.items ?? []).length && (
          <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
            {t("retail.retailStockCountCardSection.noStockCountsYetAtThis")}
          </div>
        )}
        {sessionsQuery.data && sessionsQuery.data.totalPages > 1 && (
          <PaginationBar
            page={state.sessionPage}
            totalPages={sessionsQuery.data.totalPages}
            total={sessionsQuery.data.total}
            pageSize={sessionsQuery.data.pageSize}
            onPageChange={state.setSessionPage}
            noun={t("retail.sessions")}
          />
        )}
      </CardContent>
    </Card>
  );
}
