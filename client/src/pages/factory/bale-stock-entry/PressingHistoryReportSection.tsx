// Extracted from ./PressingHistoryReport.tsx to keep that module under the source-size cap.
import { LayoutList, List, ShieldCheck } from "lucide-react";
import { usePressingHistoryColumnRules } from "./usePressingHistoryColumnRules";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { pressingCell, pressingDisplayDateTime } from "../pressing-scanner/pressingReportClient";
import PressingCorrectionReview from "./PressingCorrectionReview";
import {
  countText,
  formatError,
  kgText,
  usePressingHistoryReportState,
  workerName,
} from "./usePressingHistoryReportState";

export function PressingHistoryReportSection({
  canCorrect,
  companyId,
  condensed,
  detail,
  filters,
  pageCount,
  report,
  setFilters,
  setShowCorrections,
  showCorrections,
  simpleMode,
  update,
  userId,
}: Pick<
  ReturnType<typeof usePressingHistoryReportState>,
  | "canCorrect"
  | "companyId"
  | "condensed"
  | "detail"
  | "filters"
  | "pageCount"
  | "report"
  | "setFilters"
  | "setShowCorrections"
  | "showCorrections"
  | "simpleMode"
  | "update"
  | "userId"
>) {
  const history = usePressingHistoryColumnRules({ companyId, userId, filters,
    live: report.data, liveReady: !report.isLoading && !report.isError && !report.isPlaceholderData, corrections: showCorrections });
  const useComplete = !!history.complete;
  const displayedPage = useComplete ? history.page : filters.page;
  const displayedPages = useComplete ? history.pages : pageCount;
  return (
    <div id="pressing-history-content" className="space-y-3 border-t p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border bg-muted/40 p-1" aria-label="Pressing report view">
          <Button
            type="button"
            size="sm"
            variant={filters.mode === "condensed" ? "secondary" : "ghost"}
            className="h-8"
            aria-pressed={filters.mode === "condensed"}
            onClick={() => update({ mode: "condensed" })}
          >
            <LayoutList className="me-1.5 h-4 w-4" />
            Condensed
          </Button>
          <Button
            type="button"
            size="sm"
            variant={filters.mode === "detailed" ? "secondary" : "ghost"}
            className="h-8"
            aria-pressed={filters.mode === "detailed"}
            onClick={() => update({ mode: "detailed" })}
          >
            <List className="me-1.5 h-4 w-4" />
            Detailed
          </Button>
        </div>
        <span className="text-xs text-muted-foreground">Server-confirmed history</span>
      </div>
      {report.isLoading && <p className="text-sm text-muted-foreground">Loading scans…</p>}
      {report.isError && (
        <p role="alert" className="text-sm text-destructive">
          {formatError(report.error)}
        </p>
      )}
      {!showCorrections && (
        <div className="space-y-2 print:hidden">
          {!useComplete && !history.requested && !report.isLoading && !report.isError && !!report.data?.total && (
            <Button type="button" variant="outline" size="sm" onClick={history.request}>Enable column filters across all matching pages</Button>
          )}
          {history.requested && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {history.loading ? "Loading complete history…" : useComplete ? "Column filters apply to the complete saved cutoff; live totals and exports are unchanged." : "Complete history unavailable."}
              <Button type="button" variant="ghost" size="sm" onClick={history.clear}>Return to live pages</Button>
            </div>
          )}
          {history.error && <p role="alert" className="text-sm text-destructive">{formatError(history.error)}</p>}
          {history.controls}
        </div>
      )}
      {filters.mode === "detailed" ? (
        <DataTable
          minimumWidth="680px"
          emptyMessage={report.isFetching ? "" : "No scanned items for these filters."}
          columns={[
            {
              id: "reference",
              header: "Reference",
              className: "font-mono text-xs font-semibold",
              cell: (row) => row.referenceNumber,
            },
            { id: "article", header: "Article", cell: (row) => row.articleCode || "—" },
            { id: "product", header: "Product", cell: (row) => row.productName || "—" },
            { id: "kg", header: "KG", numeric: true, className: "font-medium", cell: (row) => kgText(row.weightKg) },
            { id: "worker", header: "Scanned by", cell: (row) => workerName(row.operatorName) },
            {
              id: "time",
              header: "Date & Time (Beirut)",
              className: "text-xs tabular-nums",
              cell: (row) => pressingCell(row, "confirmedAt"),
            },
          ]}
          rows={useComplete ? history.details : detail}
          rowKey={(row) => row.id}
        />
      ) : (
        <DataTable
          minimumWidth="680px"
          emptyMessage={report.isFetching ? "" : "No scanned items for these filters."}
          columns={[
            {
              id: "day",
              header: "Day",
              className: "text-xs tabular-nums",
              cell: (row) => pressingCell(row, "productionDate"),
            },
            { id: "worker", header: "Worker", className: "font-medium", cell: (row) => workerName(row.operatorName) },
            { id: "product", header: "Product name", cell: (row) => row.productName || "—" },
            {
              id: "items",
              header: "Items",
              numeric: true,
              className: "font-semibold",
              cell: (row) => countText(row.bales),
            },
            { id: "kg", header: "KG", numeric: true, className: "font-medium", cell: (row) => kgText(row.weightKg) },
            {
              id: "first",
              header: "First scan (Beirut)",
              className: "text-xs tabular-nums",
              cell: (row) => pressingDisplayDateTime(row.firstScanAt, row.timezoneName),
            },
            {
              id: "last",
              header: "Last scan (Beirut)",
              className: "text-xs tabular-nums",
              cell: (row) => pressingDisplayDateTime(row.lastScanAt, row.timezoneName),
            },
          ]}
          rows={useComplete ? history.condensed : condensed}
          rowKey={(row, index) =>
            [
              row.productionDate,
              row.operatorUserId,
              row.articleCode,
              row.productName,
              row.shiftId,
              row.voided,
              index,
            ].join(":")
          }
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {countText(useComplete ? history.count : report.data?.total)} {filters.mode === "condensed" ? "groups" : "scans"} · Page {displayedPage} /{" "}
          {displayedPages}
        </span>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={displayedPage <= 1}
            onClick={() => useComplete ? history.setPage(displayedPage - 1) : setFilters((current) => ({ ...current, page: current.page - 1 }))}
          >
            Previous
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={displayedPage >= displayedPages}
            onClick={() => useComplete ? history.setPage(displayedPage + 1) : setFilters((current) => ({ ...current, page: current.page + 1 }))}
          >
            Next
          </Button>
        </div>
      </div>
      {canCorrect && !simpleMode && (
        <div className="border-t pt-2">
          <Button size="sm" variant="ghost" onClick={() => { history.clear(); setShowCorrections((value) => !value); }}>
            <ShieldCheck className="me-2 h-4 w-4" />
            {showCorrections ? "Hide scan actions" : "Manage scans"}
          </Button>
          {showCorrections && <PressingCorrectionReview companyId={companyId} userId={userId} rows={detail} />}
        </div>
      )}
    </div>
  );
}
