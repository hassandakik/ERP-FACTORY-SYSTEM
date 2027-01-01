// Extracted from ./StockItemDetail.tsx
import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui/page-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Package, TrendingUp } from "lucide-react";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import {
  formatSmartNumber,
  StockItemDetailCardSection,
  type InventoryLocation,
  type Sale,
} from "./useStockItemDetailState";
import type { StockItemDetails } from "@/pages/useStockItemDetailStateTypes";
import type { useStockItemDetailState } from "./useStockItemDetailState";
import { purchaseColumns, saleColumns } from "./stockItemDetailColumnHeaders";
import { FilteredNote, FilterNoMatchesMessage, MobileFilters } from "./stock-ledger/columnFilterParts";
import { useShownAndTotalFooter } from "./stock-ledger/useShownAndTotalFooter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockSummaryCatalog, StockSummaryMessage, type StockSummaryMessageKey } from "@/i18n/catalog/stock-summary";

type Purchase = StockItemDetails["purchases"][number];
type FormatAmount = ReturnType<typeof useStockItemDetailState>["formatAmount"];
const sum = <Row,>(rows: readonly Row[], value: (row: Row) => string | null | undefined) =>
  rows.reduce((total, row) => total + (parseFloat(value(row) || "0") || 0), 0);

const PURCHASE_MENUS_ID = "stock-detail-purchases";

export function StockItemDetailMovementCards({
  itemDetails,
  formatAmount,
  filteredSales,
  handleSaleClick,
  formatDisplayDate,
  filteredInventoryLocations,
  filterScope,
}: {
  itemDetails: StockItemDetails;
  formatAmount: FormatAmount;
  filteredSales: Sale[];
  handleSaleClick: (sale: Sale) => void;
  formatDisplayDate: (date: Date | string) => string;
  filteredInventoryLocations: InventoryLocation[];
  /** Company, item, period and location toolbar scope; a change starts with no header rules. */
  filterScope: string;
}) {
  const { t } = useModuleTranslation(stockSummaryCatalog);

  const sales = useLoadedTableColumnMenus(filteredSales, saleColumns, filterScope, "stock-detail-sales");
  const saleRows = sales.filteredRows;
  const totals = useShownAndTotalFooter({
    columns: saleHistoryColumns({ t, render: sales.render, formatDisplayDate, formatAmount }),
    amounts: {
      quantity: {
        shown: formatSmartNumber(sum(saleRows, (row) => row.quantity)),
        total: formatSmartNumber(sum(filteredSales, (row) => row.quantity)),
      },
      rate: {
        shown: formatAmount(sum(saleRows, (row) => row.totalSales)),
        total: formatAmount(sum(filteredSales, (row) => row.totalSales)),
      },
    },
    filtered: sales.active,
    shownLabel: t("stock.movement.shown"),
    totalLabel: t("stock.movement.total"),
    shownTestId: "stock-detail-sales-shown-total",
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
      <PurchaseHistoryCard itemDetails={itemDetails} filterScope={filterScope} formatAmount={formatAmount} />

      <Card className="flex flex-col">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <TrendingUp className="h-4 w-4" />
            {t("stock.movement.sales")}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex-1 overflow-hidden max-sm:overflow-visible phone-land:overflow-visible">
          {filteredSales.length ? (
            <>
              <MobileFilters testId="stock-detail-sales-mobile-filters">
                {sales.render("date", "mobile")}
                {sales.render("location", "mobile")}
                {sales.render("quantity", "mobile")}
                {sales.render("rate", "mobile")}
              </MobileFilters>
              {sales.active && (
                <FilteredNote
                  shown={saleRows.length}
                  total={filteredSales.length}
                  clear={sales.clear}
                  testId="stock-detail-sales-filtered"
                />
              )}
              <div className="h-64 overflow-y-auto max-sm:h-auto max-sm:overflow-visible phone-land:h-auto phone-land:overflow-visible">
                <DataTable
                  {...totals}
                  rows={saleRows}
                  rowKey={(sale, index) => `${sale.voucherNumber}:${index}`}
                  rowProps={(sale) => ({
                    "data-testid": "row-stock-detail-sale",
                    className: sale.voucherId ? "hover-elevate" : "cursor-default",
                  })}
                  onRowClick={handleSaleClick}
                  emptyMessage={<FilterNoMatchesMessage />}
                />
              </div>
            </>
          ) : (
            <EmptyState title={t("stock.movement.noSales")} />
          )}
        </CardContent>
      </Card>

      <StockItemDetailCardSection
        filteredInventoryLocations={filteredInventoryLocations}
        formatAmount={formatAmount}
        filterScope={filterScope}
      />
    </div>
  );
}

type SaleMenus = ReturnType<typeof useLoadedTableColumnMenus<Sale, (typeof saleColumns.fields)[number]>>["render"];

/** A heading with its filter menu; phones use the filter strip above the cards. */
const heading = (label: string, menu: ReactNode) => ({
  header: label,
  headerMenu: (
    <>
      {label} {menu}
    </>
  ),
});

function saleHistoryColumns({
  t,
  render,
  formatDisplayDate,
  formatAmount,
}: {
  t: (key: StockSummaryMessageKey) => string;
  render: SaleMenus;
  formatDisplayDate: (date: Date | string) => string;
  formatAmount: FormatAmount;
}): DataTableColumn<Sale>[] {
  return [
    {
      id: "date",
      ...heading(t("stock.movement.date"), render("date", "desktop", true)),
      cell: (sale) => formatDisplayDate(new Date(sale.saleDate)),
      className: "text-sm",
    },
    {
      id: "location",
      ...heading(t("stock.movement.location"), render("location", "desktop", true)),
      cell: (sale) => sale.locationName || "-",
      className: "text-sm",
    },
    {
      id: "quantity",
      ...heading(t("stock.movement.qty"), render("quantity", "desktop", true)),
      cell: (sale) => formatSmartNumber(sale.quantity),
      align: "end",
      className: "font-mono text-sm",
    },
    {
      id: "rate",
      ...heading(t("stock.movement.rate"), render("rate", "desktop", true)),
      cell: (sale) => formatAmount(parseFloat(sale.sellingPrice)),
      align: "end",
      className: "font-mono text-sm",
    },
  ];
}

function renderCardHeader() {
  return (
    <CardHeader className="pb-3">
      <CardTitle className="text-base flex items-center gap-2">
        <Package className="h-4 w-4" />
        <StockSummaryMessage k="stock.movement.purchases" />
      </CardTitle>
    </CardHeader>
  );
}

function purchaseTableColumns(
  t: (key: StockSummaryMessageKey) => string,
  menu: (field: "container" | "quantity", surface: "desktop", iconOnly: true) => ReactNode,
  formatAmount: FormatAmount
): DataTableColumn<Purchase>[] {
  return [
    {
      id: "container",
      ...heading(t("stock.movement.container"), menu("container", "desktop", true)),
      cell: (purchase) => purchase.containerNumber || purchase.supplierName || "-",
      className: "text-sm font-mono",
    },
    {
      id: "quantity",
      ...heading(t("stock.movement.qty"), menu("quantity", "desktop", true)),
      cell: (purchase) => formatSmartNumber(purchase.quantity),
      align: "end",
      className: "font-mono text-sm",
    },
    {
      id: "rate",
      header: t("stock.movement.rate"),
      cell: (purchase) => formatAmount(parseFloat(purchase.rate)),
      align: "end",
      className: "font-mono text-sm",
    },
  ];
}

function PurchaseHistoryCard({
  itemDetails,
  filterScope,
  formatAmount,
}: {
  itemDetails: StockItemDetails;
  filterScope: string;
  formatAmount: FormatAmount;
}) {
  const { t } = useModuleTranslation(stockSummaryCatalog);

  const purchases = useLoadedTableColumnMenus(itemDetails.purchases, purchaseColumns, filterScope, PURCHASE_MENUS_ID);
  const purchaseRows = purchases.filteredRows;
  const columns = purchaseTableColumns(t, purchases.render, formatAmount);
  const totals = useShownAndTotalFooter({
    columns,
    amounts: {
      quantity: {
        shown: formatSmartNumber(sum(purchaseRows, (row) => row.quantity)),
        total: formatSmartNumber(sum(itemDetails.purchases, (row) => row.quantity)),
      },
      rate: {
        shown: formatAmount(sum(purchaseRows, (row) => row.amount)),
        total: formatAmount(sum(itemDetails.purchases, (row) => row.amount)),
      },
    },
    filtered: purchases.active,
    shownLabel: t("stock.movement.shown"),
    totalLabel: t("stock.movement.total"),
    shownTestId: "stock-detail-purchases-shown-total",
  });
  return (
    <Card className="flex flex-col">
      {renderCardHeader()}
      <CardContent className="flex-1 overflow-hidden max-sm:overflow-visible phone-land:overflow-visible">
        {itemDetails.purchases.length ? (
          <>
            <MobileFilters testId="stock-detail-purchases-mobile-filters">
              {purchases.render("container", "mobile")}
              {purchases.render("quantity", "mobile")}
            </MobileFilters>
            {purchases.active && (
              <FilteredNote
                shown={purchaseRows.length}
                total={itemDetails.purchases.length}
                clear={purchases.clear}
                testId="stock-detail-purchases-filtered"
              />
            )}
            <div className="h-64 overflow-y-auto max-sm:h-auto max-sm:overflow-visible phone-land:h-auto phone-land:overflow-visible">
              <DataTable
                {...totals}
                rows={purchaseRows}
                rowKey={(purchase, index) => `${purchase.poNumber}:${index}`}
                rowProps={() => ({ "data-testid": "row-stock-detail-purchase" })}
                emptyMessage={<FilterNoMatchesMessage />}
              />
            </div>
          </>
        ) : (
          <EmptyState title={t("stock.movement.noPurchases")} />
        )}
      </CardContent>
    </Card>
  );
}
