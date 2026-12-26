import { formatQuantity } from "@/lib/format";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Package, Pencil } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { baleHistoryExportColumns } from "./baleHistoryExport";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { BaleHistoryStatusBadge } from "./BaleHistoryStatusBadge";

import { BaleWeightEditDialog } from "@/components/BaleWeightEditDialog";
import { SearchField } from "@/components/ui/search-field";
import { useFactoryBaleProductMonthDetailState } from "./useFactoryBaleProductMonthDetailState";
import { FactoryBaleProductMonthDetailContent } from "./FactoryBaleProductMonthDetailContent";
import { MONTH_STATUS_FILTER } from "./historyA11y";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, FactoryProductionMessage } from "@/i18n/catalog/factory-production";

// ── Month-detail view ─────────────────────────────────────────────────────────
export function FactoryBaleProductMonthDetail() {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const {
    navigate,
    formatAmount,
    productId,
    locationId,
    year,
    backPath,
    searchTerm,
    setSearchTerm,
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
    monthName,
    formatDateTime,
    handleWeightSuccess,
  } = useFactoryBaleProductMonthDetailState();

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
        title={t("factory-production.baleDetails3", { monthName: String(monthName), year: String(year) })}
        backTarget={backPath}
        meta={
          <span data-testid="text-bale-count">
            <Package className="inline h-4 w-4 me-1" />
            {tNode("factory-production.baleS2", { count: data?.length || 0 })}
          </span>
        }
      >
        <Button
          variant="outline"
          size="sm"
          className="shrink-0 sm:ms-auto"
          onClick={() => navigate(`/factory/bale-product-history/${productId}/${locationId}/${year}/all`)}
          data-testid="button-show-all-months"
        >
          {t("factory-production.showAllMonths")}
        </Button>
        <RowsExportMenu
          title={t("factory-production.baleDetails4", { monthName: String(monthName), year: String(year) })}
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
        <BalesForCardHeader monthName={monthName} year={year} />
        <CardContent className="space-y-3">
          {/* Filter bar */}
          <div className="flex items-center gap-2 flex-wrap">
            <SearchField
              placeholder={t("factory-production.searchBaleCodeOr")}
              value={searchTerm}
              onValueChange={setSearchTerm}
              wrapperClassName="flex-1 min-w-[180px]"
              data-testid="input-bale-search"
            />
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger {...MONTH_STATUS_FILTER}>
                <SelectValue placeholder={t("factory-production.allStatus")} />
              </SelectTrigger>
              {renderSelectContent()}
            </Select>
            {(searchTerm || statusFilter !== "all") && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchTerm("");
                  setStatusFilter("all");
                }}
                data-testid="button-clear-filters"
              >
                {t("factory-production.clear")}
              </Button>
            )}
            <span className="text-sm text-muted-foreground ms-auto">
              {tNode("factory-production.baleS2", { count: filteredData.length })}
            </span>
          </div>
          {columnRules.controls}

          {/* Desktop table */}
          <FactoryBaleProductMonthDetailContent
            filteredData={filteredData}
            noRuleMatches={columnRules.noMatches}
            formatAmount={formatAmount}
            formatDateTime={formatDateTime}
            hiddenCost={hiddenCost}
            navigate={navigate}
            sellingPricePerBale={sellingPricePerBale}
            setWeightEditBale={setWeightEditBale}
          />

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
            {(!data || data.length === 0) && <EmptyState title={t("factory-production.noBalesFoundFor2")} />}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function BalesForCardHeader({
  monthName,
  year,
}: {
  monthName: ReturnType<typeof useFactoryBaleProductMonthDetailState>["monthName"];
  year: ReturnType<typeof useFactoryBaleProductMonthDetailState>["year"];
}) {
  const { tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <CardHeader className="pb-2">
      <CardTitle className="text-lg" data-testid="text-detail-title">
        {tNode("factory-production.balesFor", { monthName, year })}
      </CardTitle>
    </CardHeader>
  );
}

function renderSelectContent() {
  return (
    <SelectContent>
      <SelectItem value="all">
        <FactoryProductionMessage k="factory-production.allStatus" />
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
