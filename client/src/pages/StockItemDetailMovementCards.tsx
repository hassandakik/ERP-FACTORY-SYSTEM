import { StockReportColumnControls, useStockReportColumnMenus, type StockReportColumn } from "./stock-ledger/stockReportColumnMenus";
// Extracted from ./StockItemDetail.tsx
import { EmptyState } from "@/components/ui/page-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Package, TrendingUp } from "lucide-react";
import {
  StockItemDetailCardSection,
  formatSmartNumber,
  type InventoryLocation,
  type Sale,
} from "./useStockItemDetailState";
import type { StockItemDetails } from "@/pages/useStockItemDetailStateTypes";
import type { useStockItemDetailState } from "./useStockItemDetailState";

const purchaseColumns: StockReportColumn<StockItemDetails["purchases"][number]>[] = [
  { id: "container", label: "Container / supplier", kind: "text", value: (r) => r.containerNumber || r.supplierName || null },
  { id: "qty", label: "Qty", kind: "number", value: (r) => r.quantity },
  { id: "rate", label: "Rate", kind: "number", value: (r) => r.rate },
];
const salesColumns: StockReportColumn<Sale>[] = [
  { id: "date", label: "Date", kind: "date", value: (r) => r.saleDate?.slice(0, 10) || null },
  { id: "location", label: "Location", kind: "text", value: (r) => r.locationName },
  { id: "qty", label: "Qty", kind: "number", value: (r) => r.quantity },
  { id: "rate", label: "Rate", kind: "number", value: (r) => r.sellingPrice },
];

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
  formatAmount: ReturnType<typeof useStockItemDetailState>["formatAmount"];
  filteredSales: Sale[];
  handleSaleClick: (sale: Sale) => void;
  formatDisplayDate: (date: Date | string) => string;
  filteredInventoryLocations: InventoryLocation[];
  filterScope: string;
}) {
  const purchaseMenus = useStockReportColumnMenus(itemDetails.purchases, purchaseColumns, filterScope, "stock-detail-purchases");
  const salesMenus = useStockReportColumnMenus(filteredSales, salesColumns, filterScope, "stock-detail-sales");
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
          <StockReportColumnControls menus={purchaseMenus} />
          {itemDetails.purchases.length ? (
            <div className="h-64 overflow-y-auto">
              <Table mobileLayout="cards">
                <TableHeader className="sticky top-0 bg-background">
                  <TableRow>
                    <TableHead>{purchaseMenus.render("container", "desktop")}</TableHead>
                    <TableHead className="text-end">{purchaseMenus.render("qty", "desktop")}</TableHead>
                    <TableHead className="text-end">{purchaseMenus.render("rate", "desktop")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {purchaseMenus.filteredRows.length === 0 && <TableRow><TableCell colSpan={3} className="py-6 text-center text-muted-foreground">No purchases match the column filters.</TableCell></TableRow>}
                  {purchaseMenus.filteredRows.map((purchase, index) => (
                    <TableRow key={index}>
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
                  <TableRow className="font-semibold">
                    <TableCell>Total</TableCell>
                    <TableCell className="text-end font-mono">
                      {formatSmartNumber(
                        itemDetails.purchases.reduce((sum, purchase) => sum + parseFloat(purchase.quantity || "0"), 0)
                      )}
                    </TableCell>
                    <TableCell className="text-end font-mono">
                      {formatAmount(
                        itemDetails.purchases.reduce((sum, purchase) => sum + parseFloat(purchase.amount || "0"), 0)
                      )}
                    </TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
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
          <StockReportColumnControls menus={salesMenus} />
          {filteredSales.length ? (
            <div className="h-64 overflow-y-auto">
              <Table mobileLayout="cards">
                <TableHeader className="sticky top-0 bg-background">
                  <TableRow>
                    <TableHead>{salesMenus.render("date", "desktop")}</TableHead>
                    <TableHead>{salesMenus.render("location", "desktop")}</TableHead>
                    <TableHead className="text-end">{salesMenus.render("qty", "desktop")}</TableHead>
                    <TableHead className="text-end">{salesMenus.render("rate", "desktop")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {salesMenus.filteredRows.length === 0 && <TableRow><TableCell colSpan={4} className="py-6 text-center text-muted-foreground">No sales match the column filters.</TableCell></TableRow>}
                  {salesMenus.filteredRows.map((sale, index) => (
                    <TableRow
                      key={index}
                      onClick={() => handleSaleClick(sale)}
                      className={sale.voucherId ? "cursor-pointer hover-elevate" : ""}
                    >
                      <TableCell className="text-sm">{formatDisplayDate(new Date(sale.saleDate))}</TableCell>
                      <TableCell className="text-sm">{sale.locationName || "-"}</TableCell>
                      <TableCell className="text-end font-mono text-sm">{formatSmartNumber(sale.quantity)}</TableCell>
                      <TableCell className="text-end font-mono text-sm">
                        {formatAmount(parseFloat(sale.sellingPrice))}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow className="font-semibold">
                    <TableCell>Total</TableCell>
                    <TableCell />
                    <TableCell className="text-end font-mono">
                      {formatSmartNumber(
                        filteredSales.reduce((sum, sale) => sum + parseFloat(sale.quantity || "0"), 0)
                      )}
                    </TableCell>
                    <TableCell className="text-end font-mono">
                      {formatAmount(filteredSales.reduce((sum, sale) => sum + parseFloat(sale.totalSales || "0"), 0))}
                    </TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
          ) : (
            <EmptyState title="No sales history for this location" />
          )}
        </CardContent>
      </Card>

      <StockItemDetailCardSection filteredInventoryLocations={filteredInventoryLocations} formatAmount={formatAmount} filterScope={filterScope} />
    </div>
  );
}
