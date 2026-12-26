import { ErrorText } from "@/components/error-help/ErrorText";
// Extracted from ./PressingHistoryReport.tsx to keep that module under the source-size cap.
import { LayoutList, List, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ReactNode } from "react";
import { DataTable } from "@/components/ui/data-table";
import type { DataTableColumn } from "@/components/ui/data-table-model";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

type PressingRows = Pick<ReturnType<typeof usePressingHistoryReportState>, "detail" | "condensed">;
/** Draws the filter menu of one column. */
type ColumnMenu = (field: PressingHistoryField) => ReactNode;

const detailedColumns = (menu: ColumnMenu): DataTableColumn<PressingRows["detail"][number]>[] => [
  {
    id: "reference",
    header: menu("referenceNumber"),
    label: factoryProductionText("factory-production.reference"),
    className: "font-mono text-xs font-semibold",
    cell: (row) => row.referenceNumber,
  },
  {
    id: "article",
    header: menu("articleCode"),
    label: factoryProductionText("factory-production.article"),
    cell: (row) => row.articleCode || "—",
  },
  {
    id: "product",
    header: menu("productName"),
    label: factoryProductionText("factory-production.product"),
    cell: (row) => row.productName || "—",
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
    id: "worker",
    header: menu("operatorName"),
    label: factoryProductionText("factory-production.scannedBy"),
    cell: (row) => workerName(row.operatorName),
  },
  {
    id: "time",
    header: menu("confirmedAt"),
    label: factoryProductionText("factory-production.dateTimeBeirut"),
    className: "text-xs tabular-nums",
    cell: (row) => pressingHistoryTime(row.confirmedAt) || "—",
  },
];

const condensedColumns = (menu: ColumnMenu): DataTableColumn<PressingRows["condensed"][number]>[] => [
  {
    id: "day",
    header: menu("productionDate"),
    label: factoryProductionText("factory-production.day"),
    className: "text-xs tabular-nums",
    cell: (row) => pressingCell(row, "productionDate"),
  },
  {
    id: "worker",
    header: menu("operatorName"),
    label: factoryProductionText("factory-production.worker"),
    className: "font-medium",
    cell: (row) => workerName(row.operatorName),
  },
  {
    id: "product",
    header: menu("productName"),
    label: factoryProductionText("factory-production.productName2"),
    cell: (row) => row.productName || "—",
  },
  {
    id: "items",
    header: menu("bales"),
    label: factoryProductionText("factory-production.items"),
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
    label: factoryProductionText("factory-production.firstScanBeirut"),
    className: "text-xs tabular-nums",
    cell: (row) => pressingHistoryTime(row.firstScanAt) || "—",
  },
  {
    id: "last",
    header: menu("lastScanAt"),
    label: factoryProductionText("factory-production.lastScanBeirut"),
    className: "text-xs tabular-nums",
    cell: (row) => pressingHistoryTime(row.lastScanAt) || "—",
  },
];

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
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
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
        <ToggleGroup aria-label={t("factory-production.pressingReportView")}>
          <ToggleGroupItem pressed={filters.mode === "condensed"} onClick={() => update({ mode: "condensed" })}>
            <LayoutList className="me-1.5 h-4 w-4" />
            {t("factory-production.condensed")}
          </ToggleGroupItem>
          <ToggleGroupItem pressed={filters.mode === "detailed"} onClick={() => update({ mode: "detailed" })}>
            <List className="me-1.5 h-4 w-4" />
            {t("factory-production.detailed")}
          </ToggleGroupItem>
        </ToggleGroup>
        <span className="text-xs text-muted-foreground">{t("factory-production.serverConfirmedHistoryFilters")}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 md:hidden">
          {pressingHistoryColumns(filters.mode).map((field) => menu(field, "mobile"))}
        </div>
        {headerFilters && (
          <Button size="sm" variant="outline" onClick={() => setHeaderFilters("")}>
            {t("factory-production.clearColumnFilters")}
          </Button>
        )}
      </div>
      {report.isLoading && <p className="text-sm text-muted-foreground">{t("factory-production.loadingScans")}</p>}
      {report.isError && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {formatError(report.error)}
        </ErrorText>
      )}
      {filters.mode === "detailed" ? (
        <DataTable
          minimumWidth="680px"
          emptyMessage={report.isFetching ? "" : t("factory-production.noScannedItemsFor")}
          columns={detailedColumns(menu)}
          rows={detail}
          rowKey={(row) => row.id}
        />
      ) : (
        <DataTable
          minimumWidth="680px"
          emptyMessage={report.isFetching ? "" : t("factory-production.noScannedItemsFor")}
          columns={condensedColumns(menu)}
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
          {tNode("factory-production.page", {
            countText: countText(report.data?.total),
            value: filters.mode === "condensed" ? t("factory-production.groups") : t("factory-production.scans"),
            page: filters.page,
            pageCount,
          })}
        </span>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={filters.page <= 1}
            onClick={() => setFilters((current) => ({ ...current, page: current.page - 1 }))}
          >
            {t("factory-production.previous")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={filters.page >= pageCount}
            onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}
          >
            {t("factory-production.next")}
          </Button>
        </div>
      </div>
      {canCorrect && !simpleMode && (
        <div className="border-t pt-2">
          <Button size="sm" variant="ghost" onClick={() => setShowCorrections((value) => !value)}>
            <ShieldCheck className="me-2 h-4 w-4" />
            {showCorrections ? t("factory-production.hideScanActions") : t("factory-production.manageScans")}
          </Button>
          {showCorrections && <PressingCorrectionReview companyId={companyId} userId={userId} rows={detail} />}
        </div>
      )}
    </div>
  );
}
