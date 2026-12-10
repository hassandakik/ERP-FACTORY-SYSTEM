// Extracted from ./StockItemDetail.tsx
import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MapPin, Package, TrendingUp } from "lucide-react";
import { useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { formatSmartNumber, type InventoryLocation, type Sale } from "./useStockItemDetailState";
import type { StockItemDetails } from "@/pages/useStockItemDetailStateTypes";
import type { useStockItemDetailState } from "./useStockItemDetailState";
import { locationColumns, purchaseColumns, saleColumns } from "./stockItemDetailColumnHeaders";

type FormatAmount = ReturnType<typeof useStockItemDetailState>["formatAmount"];
const sum = <Row,>(rows: readonly Row[], value: (row: Row) => string | null | undefined) =>
  rows.reduce((total, row) => total + (parseFloat(value(row) || "0") || 0), 0);

/** Shown only while header rules are active. Toolbar totals and exports keep the full scope. */
function FilteredNote({ shown, total, clear, testId }: { shown: number; total: number; clear: () => void; testId: string }) {
  return (
    <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-testid={testId}>
      <span>
        Showing {shown} of {total}. Totals and exports still cover every row above the column filters.
      </span>
      <Button type="button" size="sm" variant="ghost" className="h-6 px-2" onClick={clear}>
        Clear column filters
      </Button>
    </div>
  );
}

function MobileFilters({ testId, children }: { testId: string; children: ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap gap-1 sm:hidden" data-testid={testId}>
      {children}
    </div>
  );
}

function NoMatches({ colSpan }: { colSpan: number }) {
  return (
    <TableRow>
      <TableCell colSpan={colSpan} className="py-6 text-center text-sm text-muted-foreground">
        No rows match the column filters
      </TableCell>
    </TableRow>
  );
}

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
  const purchases = useLoadedTableColumnMenus(itemDetails.purchases, purchaseColumns, filterScope, "stock-detail-purchases");
  const sales = useLoadedTableColumnMenus(filteredSales, saleColumns, filterScope, "stock-detail-sales");
  const locations = useLoadedTableColumnMenus(
    filteredInventoryLocations,
    locationColumns,
    filterScope,
    "stock-detail-locations"
  );
  const purchaseRows = purchases.filteredRows;
  const saleRows = sales.filteredRows;
  const locationRows = locations.filteredRows;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
      <Card className="flex flex-col">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Package className="h-4 w-4" />
            Purchases
          </CardTitle>
        </CardHeader>
        <CardContent className="flex-1 overflow-hidden">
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
              <div className="h-64 overflow-y-auto">
                <Table mobileLayout="cards">
                  <TableHeader className="sticky top-0 bg-background">
                    <TableRow>
                      <TableHead>Container {purchases.render("container", "desktop")}</TableHead>
                      <TableHead className="text-right">Qty {purchases.render("quantity", "desktop")}</TableHead>
                      <TableHead className="text-right">Rate</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {purchaseRows.length === 0 && <NoMatches colSpan={3} />}
                    {purchaseRows.map((purchase, index) => (
                      <TableRow key={`${purchase.poNumber}:${index}`} data-testid="row-stock-detail-purchase">
                        <TableCell className="text-sm font-mono">
                          {purchase.containerNumber || purchase.supplierName || "-"}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {formatSmartNumber(purchase.quantity)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {formatAmount(parseFloat(purchase.rate))}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    {purchases.active && (
                      <TableRow className="text-muted-foreground" data-testid="stock-detail-purchases-shown-total">
                        <TableCell>Shown</TableCell>
                        <TableCell className="text-right font-mono">
                          {formatSmartNumber(sum(purchaseRows, (row) => row.quantity))}
                        </TableCell>
                        <TableCell className="text-right font-mono">
                          {formatAmount(sum(purchaseRows, (row) => row.amount))}
                        </TableCell>
                      </TableRow>
                    )}
                    <TableRow className="font-semibold">
                      <TableCell>Total</TableCell>
                      <TableCell className="text-right font-mono">
                        {formatSmartNumber(sum(itemDetails.purchases, (row) => row.quantity))}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {formatAmount(sum(itemDetails.purchases, (row) => row.amount))}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </>
          ) : (
            <EmptyState title="No purchase history" />
          )}
        </CardContent>
      </Card>

      <Card className="flex flex-col">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <TrendingUp className="h-4 w-4" />
            Sales
          </CardTitle>
        </CardHeader>
        <CardContent className="flex-1 overflow-hidden">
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
              <div className="h-64 overflow-y-auto">
                <Table mobileLayout="cards">
                  <TableHeader className="sticky top-0 bg-background">
                    <TableRow>
                      <TableHead>Date {sales.render("date", "desktop")}</TableHead>
                      <TableHead>Location {sales.render("location", "desktop")}</TableHead>
                      <TableHead className="text-right">Qty {sales.render("quantity", "desktop")}</TableHead>
                      <TableHead className="text-right">Rate {sales.render("rate", "desktop")}</TableHead>
                    </TableRow>
                  </TableHeader>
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
                        <TableCell className="text-right font-mono text-sm">{formatSmartNumber(sale.quantity)}</TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {formatAmount(parseFloat(sale.sellingPrice))}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    {sales.active && (
                      <TableRow className="text-muted-foreground" data-testid="stock-detail-sales-shown-total">
                        <TableCell>Shown</TableCell>
                        <TableCell />
                        <TableCell className="text-right font-mono">
                          {formatSmartNumber(sum(saleRows, (row) => row.quantity))}
                        </TableCell>
                        <TableCell className="text-right font-mono">
                          {formatAmount(sum(saleRows, (row) => row.totalSales))}
                        </TableCell>
                      </TableRow>
                    )}
                    <TableRow className="font-semibold">
                      <TableCell>Total</TableCell>
                      <TableCell />
                      <TableCell className="text-right font-mono">
                        {formatSmartNumber(sum(filteredSales, (row) => row.quantity))}
                      </TableCell>
                      <TableCell className="text-right font-mono">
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

      <Card className="lg:col-span-2 flex flex-col">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <MapPin className="h-4 w-4" />
            Current Inventory Locations
          </CardTitle>
        </CardHeader>
        <CardContent className="flex-1 overflow-hidden">
          {filteredInventoryLocations.length ? (
            <>
              <MobileFilters testId="stock-detail-locations-mobile-filters">
                {locations.render("location", "mobile")}
                {locations.render("quantity", "mobile")}
              </MobileFilters>
              {locations.active && (
                <FilteredNote
                  shown={locationRows.length}
                  total={filteredInventoryLocations.length}
                  clear={locations.clear}
                  testId="stock-detail-locations-filtered"
                />
              )}
              <div className="h-64 overflow-y-auto">
                <Table mobileLayout="cards">
                  <TableHeader className="sticky top-0 bg-background">
                    <TableRow>
                      <TableHead>Location {locations.render("location", "desktop")}</TableHead>
                      <TableHead className="text-right">Quantity {locations.render("quantity", "desktop")}</TableHead>
                      <TableHead className="text-right">Avg Rate</TableHead>
                      <TableHead className="text-right">Total Value</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {locationRows.length === 0 && <NoMatches colSpan={4} />}
                    {locationRows.map((location) => (
                      <TableRow key={location.locationId} data-testid="row-stock-detail-location">
                        <TableCell className="text-sm">{location.locationName}</TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {formatSmartNumber(location.quantity)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {formatAmount(parseFloat(location.averageRate))}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {formatAmount(parseFloat(location.totalValue))}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                  <TableFooter>
                    {locations.active && (
                      <TableRow className="text-muted-foreground" data-testid="stock-detail-locations-shown-total">
                        <TableCell>Shown</TableCell>
                        <TableCell className="text-right font-mono">
                          {formatSmartNumber(sum(locationRows, (row) => row.quantity))}
                        </TableCell>
                        <TableCell />
                        <TableCell className="text-right font-mono">
                          {formatAmount(sum(locationRows, (row) => row.totalValue))}
                        </TableCell>
                      </TableRow>
                    )}
                    <TableRow className="font-semibold">
                      <TableCell>Total</TableCell>
                      <TableCell className="text-right font-mono">
                        {formatSmartNumber(sum(filteredInventoryLocations, (row) => row.quantity))}
                      </TableCell>
                      <TableCell />
                      <TableCell className="text-right font-mono">
                        {formatAmount(sum(filteredInventoryLocations, (row) => row.totalValue))}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            </>
          ) : (
            <div className="h-64 flex items-center justify-center text-muted-foreground">
              No inventory at this location
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
