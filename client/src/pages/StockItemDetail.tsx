import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Package, MapPin, X, Calendar, ChevronDown } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { PageHeader } from "@/components/PageHeader";
import { useCompany } from "@/contexts/CompanyContext";
import { RowsExportMenu, type RowsExportColumn } from "@/components/export/RowsExportMenu";
import {
  PRESET_LABELS,
  useStockItemDetailState,
  type DatePreset,
  type InventoryLocation,
  type Sale,
} from "./useStockItemDetailState";
import { StockItemDetailMovementCards } from "./StockItemDetailMovementCards";
import type { StockItemDetails } from "./useStockItemDetailStateTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockSummaryCatalog, StockSummaryMessage } from "@/i18n/catalog/stock-summary";

function sumField<Row>(rows: readonly Row[] | undefined, key: keyof Row): number {
  return (rows ?? []).reduce((sum, row) => sum + parseFloat(String(row[key] ?? "0") || "0"), 0);
}

type Purchase = StockItemDetails["purchases"][number];

const PURCHASE_COLUMNS: RowsExportColumn<Purchase>[] = [
  { header: "Container", value: (row) => row.containerNumber || row.supplierName || "-" },
  { header: "Qty", value: (row) => row.quantity, type: "number" },
  { header: "Rate", value: (row) => row.rate, type: "number" },
  { header: "Amount", value: (row) => row.amount, type: "number" },
];

// Totals sit under Qty and Amount (the amount total used to land under Rate).
const purchaseFooter = (rows: Purchase[] | undefined) => [
  "Total",
  sumField(rows, "quantity"),
  null,
  sumField(rows, "amount"),
];

export default function StockItemDetail() {
  const { t, tNode } = useModuleTranslation(stockSummaryCatalog);

  const {
    applyPreset,
    detailsError,
    detailsFetching,
    detailsLoading,
    filteredInventoryLocations,
    filteredSales,
    formatAmount,
    formatDisplayDate,
    fromDate,
    handleBack,
    handleSaleClick,
    itemDetails,
    itemId,
    locationOptions,
    preset,
    refetchDetails,
    selectedItem,
    selectedLocation,
    setFromDate,
    setSelectedLocation,
    setToDate,
    stockItemsQuery,
    toDate,
  } = useStockItemDetailState();
  const { selectedCompany } = useCompany();

  if (!itemId || itemDetails === null) return <StockItemNotFound handleBack={handleBack} />;

  return (
    <div className="space-y-4 sm:space-y-6 sm:p-6">
      <PageHeader
        title={selectedItem?.name || "Stock Item Detail"}
        subtitle="Purchase history, sales history, and current inventory locations"
        onBack={handleBack}
        backButtonTestId="button-back-to-stock-query"
      >
        <RowsExportMenu
          title={t("stock.detail.details", { name: String(selectedItem?.name ?? "Stock Item") })}
          sheetName="Purchases"
          rows={itemDetails?.purchases ?? []}
          columns={PURCHASE_COLUMNS}
          footer={purchaseFooter(itemDetails?.purchases)}
          extraSheets={[
            {
              name: "Sales",
              rows: filteredSales,
              columns: [
                { header: "Date", value: (row: Sale) => formatDisplayDate(new Date(row.saleDate)) },
                { header: "Location", value: (row: Sale) => row.locationName || "-" },
                { header: "Qty", value: (row: Sale) => row.quantity, type: "number" },
                { header: "Rate", value: (row: Sale) => row.sellingPrice, type: "number" },
                { header: "Amount", value: (row: Sale) => row.totalSales, type: "number" },
              ],
              footer: ["Total", null, sumField(filteredSales, "quantity"), null, sumField(filteredSales, "totalSales")],
            },
            {
              name: "Inventory Locations",
              rows: filteredInventoryLocations,
              columns: [
                { header: "Location", value: (row: InventoryLocation) => row.locationName },
                { header: "Quantity", value: (row: InventoryLocation) => row.quantity, type: "number" },
                { header: "Avg Rate", value: (row: InventoryLocation) => row.averageRate, type: "number" },
                { header: "Total Value", value: (row: InventoryLocation) => row.totalValue, type: "number" },
              ],
              footer: [
                "Total",
                sumField(filteredInventoryLocations, "quantity"),
                null,
                sumField(filteredInventoryLocations, "totalValue"),
              ],
            },
          ]}
          period={{ from: fromDate || null, to: toDate || null }}
          filters={selectedLocation === "all" ? undefined : [{ label: "Location", value: selectedLocation }]}
          resource="erp.stock_items"
        />
      </PageHeader>

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="gap-2" data-testid="button-date-preset">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                {PRESET_LABELS[preset]}
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {(
                [
                  "all",
                  "today",
                  "yesterday",
                  "this-month",
                  "last-1-month",
                  "last-6-months",
                  "this-year",
                ] as DatePreset[]
              ).map((option) => (
                <DropdownMenuItem
                  key={option}
                  onClick={() => applyPreset(option)}
                  className={preset === option ? "bg-accent" : ""}
                >
                  {PRESET_LABELS[option]}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => applyPreset("custom")}
                className={preset === "custom" ? "bg-accent" : ""}
              >
                {t("stock.detail.customRange")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {renderButtonLocationFilter(selectedLocation, setSelectedLocation, locationOptions)}

          {preset === "custom" && (
            <>
              <ReportPeriodFilter
                value={{ fromDate, toDate, preset: "custom" }}
                onChange={(v) => {
                  setFromDate(v.fromDate);
                  setToDate(v.toDate);
                }}
                data-testid="stock-item-detail-period"
              />
              <Button variant="ghost" size="sm" onClick={() => applyPreset("all")} className="gap-1.5">
                <X className="h-3.5 w-3.5" />
                {t("stock.detail.clearDates")}
              </Button>
            </>
          )}
          {(preset !== "all" || selectedLocation !== "all") && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                applyPreset("all");
                setSelectedLocation("all");
              }}
              className="gap-1.5"
            >
              <X className="h-3.5 w-3.5" />
              {t("stock.detail.clearFilters")}
            </Button>
          )}
          {selectedLocation !== "all" && (
            <span className="text-xs text-muted-foreground">
              {tNode("stock.detail.locationScope", { selectedLocation })}
            </span>
          )}
        </div>
      </Card>

      {stockItemsQuery.isError && !selectedItem && (
        <ErrorState
          title={t("stock.detail.loadFailed")}
          description={stockItemsQuery.error?.message}
          actionLabel="Retry"
          onAction={() => void stockItemsQuery.refetch()}
          actionPending={stockItemsQuery.isFetching}
        />
      )}
      {detailsLoading && <LoadingState title={t("stock.detail.loading")} />}
      {detailsError && (
        <ErrorState
          title={t("stock.detail.loadError")}
          description={itemDetails ? "Showing the last loaded details for this period." : detailsError.message}
          actionLabel="Retry"
          onAction={() => void refetchDetails()}
          actionPending={detailsFetching}
        />
      )}
      {itemDetails && (
        <StockItemDetailMovementCards
          itemDetails={itemDetails}
          formatAmount={formatAmount}
          filteredSales={filteredSales}
          handleSaleClick={handleSaleClick}
          formatDisplayDate={formatDisplayDate}
          filteredInventoryLocations={filteredInventoryLocations}
          filterScope={JSON.stringify([
            selectedCompany?.id,
            selectedCompany?.role,
            itemId,
            fromDate,
            toDate,
            selectedLocation,
          ])}
        />
      )}
    </div>
  );
}

function renderButtonLocationFilter(
  selectedLocation: string,
  setSelectedLocation: React.Dispatch<React.SetStateAction<string>>,
  locationOptions: string[]
) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="gap-2" data-testid="button-location-filter">
          <MapPin className="h-4 w-4 text-muted-foreground" />
          <span>{selectedLocation === "all" ? "All Locations" : selectedLocation}</span>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-52">
        <DropdownMenuItem
          onClick={() => setSelectedLocation("all")}
          className={selectedLocation === "all" ? "bg-accent" : ""}
        >
          <StockSummaryMessage k="stock.detail.allLocations" />
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {locationOptions.map((location) => (
          <DropdownMenuItem
            key={location}
            onClick={() => setSelectedLocation(location)}
            className={selectedLocation === location ? "bg-accent" : ""}
          >
            {location}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StockItemNotFound({ handleBack }: { handleBack: () => void }) {
  const { t } = useModuleTranslation(stockSummaryCatalog);
  return (
    <div className="space-y-4 sm:p-6">
      <PageHeader
        title={t("stock.detail.stockItemDetail")}
        onBack={handleBack}
        backButtonTestId="button-back-to-stock-query"
      />
      <EmptyState icon={Package} title={t("stock.detail.stockItemNotFound")} />
    </div>
  );
}
