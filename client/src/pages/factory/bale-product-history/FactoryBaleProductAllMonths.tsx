import type { BaleItem } from "@/pages/factory/bale-product-history/types";
import type { DataTableColumn } from "@/components/ui/data-table";
import { formatQuantity } from "@/lib/format";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Package, Pencil } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { baleHistoryExportColumns } from "./baleHistoryExport";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { BaleHistoryStatusBadge } from "./BaleHistoryStatusBadge";

import { BaleWeightEditDialog } from "@/components/BaleWeightEditDialog";
import { useFactoryBaleProductAllMonthsState } from "./useFactoryBaleProductAllMonthsState";
import { ALL_STATUS_FILTER } from "./historyA11y";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, FactoryProductionMessage } from "@/i18n/catalog/factory-production";

const BALE_CODE_COLUMN: DataTableColumn<BaleItem> = {
  id: "baleCode",
  header: <FactoryProductionMessage k="factory-production.baleCode2" />,
  className: "font-medium font-mono",
  cellProps: (bale) => ({ "data-testid": `text-bale-code-${bale.id}` }),
  cell: (bale) => bale.baleCode,
};

const STATUS_COLUMN: DataTableColumn<BaleItem> = {
  id: "status",
  header: <FactoryProductionMessage k="factory-production.status" />,
  cellProps: (bale) => ({ "data-testid": `text-status-${bale.id}` }),
  cell: (bale) => <BaleHistoryStatusBadge bale={bale} />,
};

// ── All-months detail view ────────────────────────────────────────────────────
export function FactoryBaleProductAllMonths() {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const {
    navigate,
    formatAmount,
    recordChanges,
    year,
    backPath,
    statusFilter,
    setStatusFilter,
    weightEditBale,
    setWeightEditBale,
    hiddenCost,
    isLoading,
    isError,
    responseData,
    refetch,
    data,
    sellingPricePerBale,
    filteredData,
    columnRules,
    formatDateTime,
    handleWeightSuccess,
  } = useFactoryBaleProductAllMonthsState();

  if (isLoading) {
    return (
      <div className="w-full min-w-0 max-w-full p-3 sm:p-6 space-y-6">
        <Skeleton className="h-8 w-64" data-testid="skeleton-title" />
        <Skeleton className="h-[400px] w-full" data-testid="skeleton-table" />
      </div>
    );
  }

  if (isError && !responseData) {
    return (
      <div className="w-full min-w-0 max-w-full p-3 sm:p-6">
        <ErrorState onAction={() => void refetch()} actionLabel={t("factory-production.tryAgain")} />
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 max-w-full p-3 sm:p-6 space-y-4 sm:space-y-6">
      <BaleWeightEditDialog
        bale={weightEditBale}
        onClose={() => setWeightEditBale(null)}
        onSuccess={handleWeightSuccess}
      />

      <PageHeader
        title={t("factory-production.allBaleDetails", { year: String(year) })}
        backTarget={backPath}
        meta={
          <span data-testid="text-bale-count">
            <Package className="inline h-4 w-4 me-1" />
            {tNode("factory-production.baleS", {
              count: filteredData.length,
              value:
                statusFilter !== "all" || columnRules.active
                  ? ` ${t("factory-production.of", { count: String(data?.length || 0) })}`
                  : "",
            })}
          </span>
        }
      >
        <RowsExportMenu
          title={t("factory-production.baleDetails", { year: String(year) })}
          sheetName={t("factory-production.baleDetails2")}
          rows={filteredData}
          columns={baleHistoryExportColumns({ hiddenCost, sellingPricePerBale, formatDateTime })}
          filters={
            statusFilter === "all" ? undefined : [{ label: t("factory-production.status"), value: statusFilter }]
          }
          resource="factory.bales"
        />
      </PageHeader>

      <Card>
        <CardHeader className="pb-2">
          <AllBalesSection year={year} statusFilter={statusFilter} setStatusFilter={setStatusFilter} />
        </CardHeader>
        <CardContent className="space-y-3">
          {columnRules.controls}
          {/* Desktop table */}
          <div className="hidden md:block">
            <DataTable
              columns={[
                BALE_CODE_COLUMN,
                {
                  id: "reference",
                  header: t("factory-production.reference"),
                  cellProps: (bale) => ({ "data-testid": `text-reference-${bale.id}` }),
                  cell: (bale) => (
                    <button
                      className="font-mono text-sm text-primary underline-offset-2 hover:underline cursor-pointer"
                      onClick={() =>
                        navigate(`/factory/barcode-lookup?ref=${encodeURIComponent(bale.referenceNumber)}`)
                      }
                      data-testid={`button-ref-lookup-${bale.id}`}
                    >
                      {bale.referenceNumber}
                    </button>
                  ),
                },
                {
                  id: "weightKg",
                  header: t("factory-production.weightKg"),
                  numeric: true,
                  className: "font-mono",
                  cellProps: (bale) => ({ "data-testid": `text-weight-${bale.id}` }),
                  cell: (bale) => (
                    <span className="inline-flex items-center gap-1.5 group">
                      {formatQuantity(Number(bale.weightKg))}
                      {recordChanges.allowed && (
                        <button
                          className="opacity-0 group-hover:opacity-100 touch:opacity-100 transition-opacity p-0.5 rounded-sm hover:bg-muted"
                          onClick={() =>
                            setWeightEditBale({
                              id: bale.id,
                              referenceNumber: bale.referenceNumber,
                              weightKg: bale.weightKg,
                            })
                          }
                          title={t("factory-production.correctWeight")}
                          data-testid={`button-edit-weight-${bale.id}`}
                        >
                          <Pencil className="h-3 w-3 text-muted-foreground" />
                        </button>
                      )}
                    </span>
                  ),
                },
                !hiddenCost.includes("bale_history_total_cost") && {
                  id: "sellPrice",
                  header: t("factory-production.sellPrice"),
                  numeric: true,
                  className: "font-mono",
                  cellProps: (bale) => ({ "data-testid": `text-sell-price-${bale.id}` }),
                  cell: () => (sellingPricePerBale > 0 ? formatAmount(sellingPricePerBale) : "—"),
                },
                STATUS_COLUMN,
                {
                  id: "dateTime",
                  header: <FactoryProductionMessage k="factory-production.dateTime" />,
                  className: "text-sm text-muted-foreground",
                  cellProps: (bale) => ({ "data-testid": `text-date-${bale.id}` }),
                  cell: (bale) => formatDateTime(bale.createdAt),
                },
              ]}
              rows={filteredData}
              rowKey={(bale) => bale.id}
              emptyMessage={
                <span data-testid="text-no-data">
                  {columnRules.noMatches
                    ? t("factory-production.noBalesMatchThe2")
                    : statusFilter !== "all"
                      ? t("factory-production.noBalesMatchThe3")
                      : t("factory-production.noBalesFoundFor", { year: String(year) })}
                </span>
              }
              rowProps={(bale) => ({ "data-testid": `row-bale-${bale.id}` })}
            />
          </div>

          {/* Mobile cards */}
          <div className="md:hidden space-y-2">
            {filteredData.map((bale) => (
              <div key={bale.id} className="p-3 rounded-md border text-sm" data-testid={`card-bale-${bale.id}`}>
                <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                  <span className="font-medium font-mono" data-testid={`text-mobile-bale-code-${bale.id}`}>
                    {bale.baleCode}
                  </span>
                  <span data-testid={`text-mobile-status-${bale.id}`}>
                    <BaleHistoryStatusBadge bale={bale} />
                  </span>
                </div>
                <div className="text-xs mb-2">
                  <button
                    className="font-mono text-primary underline-offset-2 hover:underline cursor-pointer"
                    onClick={() => navigate(`/factory/barcode-lookup?ref=${encodeURIComponent(bale.referenceNumber)}`)}
                    data-testid={`button-ref-lookup-mobile-${bale.id}`}
                  >
                    {bale.referenceNumber}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <div className="text-muted-foreground flex items-center gap-1">
                      {t("factory-production.weight")}
                      {recordChanges.allowed && (
                        <button
                          onClick={() =>
                            setWeightEditBale({
                              id: bale.id,
                              referenceNumber: bale.referenceNumber,
                              weightKg: bale.weightKg,
                            })
                          }
                          className="p-0.5 rounded-sm hover:bg-muted"
                          title={t("factory-production.correctWeight")}
                          data-testid={`button-edit-weight-mobile-${bale.id}`}
                        >
                          <Pencil className="h-2.5 w-2.5 text-muted-foreground" />
                        </button>
                      )}
                    </div>
                    <div className="font-mono">{formatQuantity(Number(bale.weightKg))} KG</div>
                  </div>

                  {!hiddenCost.includes("bale_history_total_cost") && (
                    <div>
                      <div className="text-muted-foreground">{t("factory-production.sellPrice")}</div>
                      <div className="font-mono">
                        {sellingPricePerBale > 0 ? formatAmount(sellingPricePerBale) : "—"}
                      </div>
                    </div>
                  )}
                </div>
                <div className="text-xs text-muted-foreground mt-2">{formatDateTime(bale.createdAt)}</div>
              </div>
            ))}
            {(!data || data.length === 0) && (
              <EmptyState
                title={t("factory-production.noBalesFoundFor", { year: String(year) })}
                data-testid="text-no-data-mobile"
              />
            )}
            {columnRules.noMatches && (
              <EmptyState title={t("factory-production.noBalesMatchThe2")} data-testid="text-no-matches-mobile" />
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function AllBalesSection({
  year,
  statusFilter,
  setStatusFilter,
}: {
  year: ReturnType<typeof useFactoryBaleProductAllMonthsState>["year"];
  statusFilter: ReturnType<typeof useFactoryBaleProductAllMonthsState>["statusFilter"];
  setStatusFilter: ReturnType<typeof useFactoryBaleProductAllMonthsState>["setStatusFilter"];
}) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <CardTitle className="text-lg" data-testid="text-detail-title">
        {tNode("factory-production.allBales", { year })}
      </CardTitle>
      <Select value={statusFilter} onValueChange={setStatusFilter}>
        <SelectTrigger {...ALL_STATUS_FILTER}>
          <SelectValue placeholder={t("factory-production.allStatuses")} />
        </SelectTrigger>
        {renderSelectContent()}
      </Select>
    </div>
  );
}

function renderSelectContent() {
  return (
    <SelectContent>
      <SelectItem value="all">
        <FactoryProductionMessage k="factory-production.allStatuses" />
      </SelectItem>
      <SelectItem value="IN_STOCK">
        <FactoryProductionMessage k="factory-production.inStock" />
      </SelectItem>
      <SelectItem value="LOST">
        <FactoryProductionMessage k="factory-production.lost" />
      </SelectItem>
      <SelectItem value="LOADING">
        <FactoryProductionMessage k="factory-production.loading2" />
      </SelectItem>
      <SelectItem value="SOLD">
        <FactoryProductionMessage k="factory-production.sold" />
      </SelectItem>
      <SelectItem value="RESERVED_FOR_ORDER">
        <FactoryProductionMessage k="factory-production.reservedForOrder" />
      </SelectItem>
      <SelectItem value="DISPATCHED">
        <FactoryProductionMessage k="factory-production.dispatched" />
      </SelectItem>
      <SelectItem value="DELETED">
        <FactoryProductionMessage k="factory-production.deleted" />
      </SelectItem>
    </SelectContent>
  );
}
