// Extracted from ./StockItemDetail.tsx
import { EmptyState } from "@/components/ui/page-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
import { FilteredNote, MobileFilters, NoMatches } from "./stock-ledger/columnFilterParts";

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
  const sales = useLoadedTableColumnMenus(filteredSales, saleColumns, filterScope, "stock-detail-sales");
  const saleRows = sales.filteredRows;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
      <PurchaseHistoryCard itemDetails={itemDetails} filterScope={filterScope} formatAmount={formatAmount} />

      <Card className="flex flex-col">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <TrendingUp className="h-4 w-4" />
            Sales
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
                <Table mobileLayout="cards">
                  <TableHeader className="sticky top-0 bg-background max-sm:[&_button]:hidden phone-land:[&_button]:hidden">
                    <TableRow>
                      <TableHead>Date {sales.render("date", "desktop", true)}</TableHead>
                      <TableHead>Location {sales.render("location", "desktop", true)}</TableHead>
                      <TableHead className="text-end">Qty {sales.render("quantity", "desktop", true)}</TableHead>
                      <TableHead className="text-end">Rate {sales.render("rate", "desktop", true)}</TableHead>
                    </TableRow>
                  </TableHeader>
                  {renderRowStockDetailSale(saleRows, handleSaleClick, formatDisplayDate, formatAmount)}
                  <TableFooter>
                    {sales.active && (
                      <TableRow className="text-muted-foreground" data-testid="stock-detail-sales-shown-total">
                        <TableCell>Shown</TableCell>
                        <TableCell />
                        <TableCell className="text-end font-mono">
                          {formatSmartNumber(sum(saleRows, (row) => row.quantity))}
                        </TableCell>
                        <TableCell className="text-end font-mono">
                          {formatAmount(sum(saleRows, (row) => row.totalSales))}
                        </TableCell>
                      </TableRow>
                    )}
                    <TableRow className="font-semibold">
                      <TableCell>Total</TableCell>
                      <TableCell />
                      <TableCell className="text-end font-mono">
                        {formatSmartNumber(sum(filteredSales, (row) => row.quantity))}
                      </TableCell>
                      <TableCell className="text-end font-mono">
                        {formatAmount(sum(filteredSales, (row) => row.totalSales))}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </>
          ) : (
            <EmptyState title="No sales history for this location" />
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

function renderRowStockDetailSale(
  saleRows: Sale[],
  handleSaleClick: (sale: Sale) => void,
  formatDisplayDate: (date: Date | string) => string,
  formatAmount: (
    amount: number | string | null | undefined,
    currency?: import("../contexts/CurrencyContextValueProvider").Currency
  ) => string
) {
  return (
    <TableBody>
      {saleRows.length === 0 && <NoMatches colSpan={4} />}
      {saleRows.map((sale, index) => (
        <TableRow
          key={`${sale.voucherNumber}:${index}`}
          data-testid="row-stock-detail-sale"
          onClick={() => handleSaleClick(sale)}
          className={sale.voucherId ? "cursor-pointer hover-elevate" : ""}
        >
          <TableCell className="text-sm">{formatDisplayDate(new Date(sale.saleDate))}</TableCell>
          <TableCell className="text-sm">{sale.locationName || "-"}</TableCell>
          <TableCell className="text-end font-mono text-sm">{formatSmartNumber(sale.quantity)}</TableCell>
          <TableCell className="text-end font-mono text-sm">{formatAmount(parseFloat(sale.sellingPrice))}</TableCell>
        </TableRow>
      ))}
    </TableBody>
  );
}

function renderCardHeader() {
  return (
    <CardHeader className="pb-3">
      <CardTitle className="text-base flex items-center gap-2">
        <Package className="h-4 w-4" />
        Purchases
      </CardTitle>
    </CardHeader>
  );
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
  const purchases = useLoadedTableColumnMenus(itemDetails.purchases, purchaseColumns, filterScope, PURCHASE_MENUS_ID);
  const purchaseRows = purchases.filteredRows;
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
              <Table mobileLayout="cards">
                <TableHeader className="sticky top-0 bg-background max-sm:[&_button]:hidden phone-land:[&_button]:hidden">
                  <TableRow>
                    <TableHead>Container {purchases.render("container", "desktop", true)}</TableHead>
                    <TableHead className="text-end">Qty {purchases.render("quantity", "desktop", true)}</TableHead>
                    <TableHead className="text-end">Rate</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {purchaseRows.length === 0 && <NoMatches colSpan={3} />}
                  {purchaseRows.map((purchase, index) => (
                    <TableRow key={`${purchase.poNumber}:${index}`} data-testid="row-stock-detail-purchase">
                      <TableCell className="text-sm font-mono">
                        {purchase.containerNumber || purchase.supplierName || "-"}
                      </TableCell>
                      <TableCell className="text-end font-mono text-sm">
                        {formatSmartNumber(purchase.quantity)}
                      </TableCell>
                      <TableCell className="text-end font-mono text-sm">
                        {formatAmount(parseFloat(purchase.rate))}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  {purchases.active && renderShownPurchases(purchaseRows, formatAmount)}
                  {renderPurchaseTotal(itemDetails, formatAmount)}
                </TableFooter>
              </Table>
            </div>
          </>
        ) : (
          <EmptyState title="No purchase history" />
        )}
      </CardContent>
    </Card>
  );
}

function renderPurchaseTotal(itemDetails: StockItemDetails, formatAmount: FormatAmount) {
  return (
    <TableRow className="font-semibold">
      <TableCell>Total</TableCell>
      <TableCell className="text-end font-mono">
        {formatSmartNumber(sum(itemDetails.purchases, (row) => row.quantity))}
      </TableCell>
      <TableCell className="text-end font-mono">
        {formatAmount(sum(itemDetails.purchases, (row) => row.amount))}
      </TableCell>
    </TableRow>
  );
}
function renderShownPurchases(purchaseRows: StockItemDetails["purchases"], formatAmount: FormatAmount) {
  return (
    <TableRow className="text-muted-foreground" data-testid="stock-detail-purchases-shown-total">
      <TableCell>Shown</TableCell>
      <TableCell className="text-end font-mono">
        {formatSmartNumber(sum(purchaseRows, (row) => row.quantity))}
      </TableCell>
      <TableCell className="text-end font-mono">{formatAmount(sum(purchaseRows, (row) => row.amount))}</TableCell>
    </TableRow>
  );
}
