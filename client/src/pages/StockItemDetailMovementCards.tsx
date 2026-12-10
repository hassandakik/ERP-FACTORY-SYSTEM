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

export function StockItemDetailMovementCards({
  itemDetails,
  formatAmount,
  filteredSales,
  handleSaleClick,
  formatDisplayDate,
  filteredInventoryLocations,
}: {
  itemDetails: StockItemDetails;
  formatAmount: ReturnType<typeof useStockItemDetailState>["formatAmount"];
  filteredSales: Sale[];
  handleSaleClick: (sale: Sale) => void;
  formatDisplayDate: (date: Date | string) => string;
  filteredInventoryLocations: InventoryLocation[];
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
      <Card className="flex flex-col">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Package className="h-4 w-4" />
            Purchases
          </CardTitle>
        </CardHeader>
        <CardContent className="flex-1 overflow-hidden max-sm:overflow-visible phone-land:overflow-visible">
          {itemDetails.purchases.length ? (
            <div className="h-64 overflow-y-auto max-sm:h-auto max-sm:overflow-visible phone-land:h-auto phone-land:overflow-visible">
              <Table mobileLayout="cards">
                <TableHeader className="sticky top-0 bg-background">
                  <TableRow>
                    <TableHead>Container</TableHead>
                    <TableHead className="text-end">Qty</TableHead>
                    <TableHead className="text-end">Rate</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {itemDetails.purchases.map((purchase, index) => (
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
        <CardContent className="flex-1 overflow-hidden max-sm:overflow-visible phone-land:overflow-visible">
          {filteredSales.length ? (
            <div className="h-64 overflow-y-auto max-sm:h-auto max-sm:overflow-visible phone-land:h-auto phone-land:overflow-visible">
              <Table mobileLayout="cards">
                <TableHeader className="sticky top-0 bg-background">
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead className="text-end">Qty</TableHead>
                    <TableHead className="text-end">Rate</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredSales.map((sale, index) => (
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

      <StockItemDetailCardSection filteredInventoryLocations={filteredInventoryLocations} formatAmount={formatAmount} />
    </div>
  );
}
