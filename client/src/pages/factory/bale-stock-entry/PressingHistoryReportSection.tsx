// Extracted from ./PressingHistoryReport.tsx to keep that module under the source-size cap.
import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { LayoutList, List, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import {
  pressingHistoryColumns,
  pressingHistoryTime,
  type PressingHistoryField,
} from "@shared/pressingHistoryColumnFilters";
import { PressingHistoryColumnFilter } from "./PressingHistoryColumnFilter";
import { pressingCell } from "../pressing-scanner/pressingReportClient";
import PressingCorrectionReview from "./PressingCorrectionReview";
import {
  countText,
  formatError,
  kgText,
  usePressingHistoryReportState,
  workerName,
} from "./usePressingHistoryReportState";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export function PressingHistoryReportSection({
  canCorrect,
  companyId,
  condensed,
  detail,
  filters,
  headerFilters,
  setHeaderFilters,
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
  | "headerFilters"
  | "setHeaderFilters"
  | "pageCount"
  | "report"
  | "setFilters"
  | "setShowCorrections"
  | "showCorrections"
  | "simpleMode"
  | "update"
  | "userId"
>) {
  const menu = (field: PressingHistoryField, surface = "desktop") => (
    <PressingHistoryColumnFilter
      key={field}
      field={field}
      filters={filters}
      companyId={companyId}
      userId={userId}
      headerFilters={headerFilters}
      setHeaderFilters={setHeaderFilters}
      surface={surface}
    />
  );
  return (
    <div id="pressing-history-content" className="space-y-3 border-t p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup aria-label="Pressing report view">
          <ToggleGroupItem pressed={filters.mode === "condensed"} onClick={() => update({ mode: "condensed" })}>
            <LayoutList className="me-1.5 h-4 w-4" />
            Condensed
          </ToggleGroupItem>
          <ToggleGroupItem pressed={filters.mode === "detailed"} onClick={() => update({ mode: "detailed" })}>
            <List className="me-1.5 h-4 w-4" />
            Detailed
          </ToggleGroupItem>
        </ToggleGroup>
        <span className="text-xs text-muted-foreground">Server-confirmed history · filters apply before paging</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 md:hidden">
          {pressingHistoryColumns(filters.mode).map((field) => menu(field, "mobile"))}
        </div>
        {headerFilters && (
          <Button size="sm" variant="outline" onClick={() => setHeaderFilters("")}>
            Clear column filters
          </Button>
        )}
      </div>
      {report.isLoading && <p className="text-sm text-muted-foreground">Loading scans…</p>}
      {report.isError && (
        <p role="alert" className="text-sm text-destructive">
          {formatError(report.error)}
          <ErrorHelpButton />
        </p>
      )}
      {filters.mode === "detailed" ? (
        <DataTable
          minimumWidth="680px"
          emptyMessage={report.isFetching ? "" : "No scanned items for these filters."}
          columns={[
            {
              id: "reference",
              header: menu("referenceNumber"),
              label: "Reference",
              className: "font-mono text-xs font-semibold",
              cell: (row) => row.referenceNumber,
            },
            { id: "article", header: menu("articleCode"), label: "Article", cell: (row) => row.articleCode || "—" },
            { id: "product", header: menu("productName"), label: "Product", cell: (row) => row.productName || "—" },
            {
              id: "kg",
              header: menu("weightKg"),
              label: "KG",
              numeric: true,
              className: "font-medium",
              cell: (row) => kgText(row.weightKg),
            },
            {
              id: "worker",
              header: menu("operatorName"),
              label: "Scanned by",
              cell: (row) => workerName(row.operatorName),
            },
            {
              id: "time",
              header: menu("confirmedAt"),
              label: "Date & Time (Beirut)",
              className: "text-xs tabular-nums",
              cell: (row) => pressingHistoryTime(row.confirmedAt) || "—",
            },
          ]}
          rows={detail}
          rowKey={(row) => row.id}
        />
      ) : (
        <DataTable
          minimumWidth="680px"
          emptyMessage={report.isFetching ? "" : "No scanned items for these filters."}
          columns={[
            {
              id: "day",
              header: menu("productionDate"),
              label: "Day",
              className: "text-xs tabular-nums",
              cell: (row) => pressingCell(row, "productionDate"),
            },
            {
              id: "worker",
              header: menu("operatorName"),
              label: "Worker",
              className: "font-medium",
              cell: (row) => workerName(row.operatorName),
            },
            {
              id: "product",
              header: menu("productName"),
              label: "Product name",
              cell: (row) => row.productName || "—",
            },
            {
              id: "items",
              header: menu("bales"),
              label: "Items",
              numeric: true,
              className: "font-semibold",
              cell: (row) => countText(row.bales),
            },
            {
              id: "kg",
              header: menu("weightKg"),
              label: "KG",
              numeric: true,
              className: "font-medium",
              cell: (row) => kgText(row.weightKg),
            },
            {
              id: "first",
              header: menu("firstScanAt"),
              label: "First scan (Beirut)",
              className: "text-xs tabular-nums",
              cell: (row) => pressingHistoryTime(row.firstScanAt) || "—",
            },
            {
              id: "last",
              header: menu("lastScanAt"),
              label: "Last scan (Beirut)",
              className: "text-xs tabular-nums",
              cell: (row) => pressingHistoryTime(row.lastScanAt) || "—",
            },
          ]}
          rows={condensed}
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
          {countText(report.data?.total)} {filters.mode === "condensed" ? "groups" : "scans"} · Page {filters.page} /{" "}
          {pageCount}
        </span>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={filters.page <= 1}
            onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}
          >
            Previous
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={filters.page >= pageCount}
            onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}
          >
            Next
          </Button>
        </div>
      </div>
      {canCorrect && !simpleMode && (
        <div className="border-t pt-2">
          <Button size="sm" variant="ghost" onClick={() => setShowCorrections((value) => !value)}>
            <ShieldCheck className="me-2 h-4 w-4" />
            {showCorrections ? "Hide scan actions" : "Manage scans"}
          </Button>
          {showCorrections && <PressingCorrectionReview companyId={companyId} userId={userId} rows={detail} />}
        </div>
      )}
    </div>
  );
}
