/**
 * Item-grouped view of the Sales Report Detail page: expandable item rows,
 * per-location sub-rows, and the individual sale records beneath.
 *
 * Extracted from SalesReportDetail.tsx during the P1 god-file split. Purely
 * presentational — grouping, colors, and P/L filtering live in
 * useSalesReportDetailModel. The mobile rendering stays in
 * SalesReportItemMobileView, matching the pre-extraction split.
 */

import { Table, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ExpandHeadCell } from "./ExpandHeadCell";
import { formatNumber } from "@/lib/formatNumber";
import { profitColor } from "../utils";
import type { SalesReportItemsViewProps } from "./SalesReportItemsViewTypes";
import { SalesReportItemsViewTableBody } from "./SalesReportItemsViewTableBody";

export function SalesReportItemsView({
  itemGroups,
  expandedItems,
  toggleItem,
  expandedLocations,
  toggleLocation,
  locationColorMap,
  multipleLocations,
  col,
  plFilter,
  totalQty,
  totalSales,
  totalCost,
  totalConfiguredCost,
  costProfit,
  configuredProfit,
  formatAmount,
}: SalesReportItemsViewProps) {
  return (
    <>
      <div className="hidden md:block">
        <Table mobileLayout="cards">
          <TableHeader className="sticky top-0 z-30 bg-background">
            <TableRow>
              <ExpandHeadCell />
              <TableHead>Item / Location</TableHead>
              {col("qty") && <TableHead className="text-end">Qty</TableHead>}
              {col("costPrice") && <TableHead className="text-end">Cost Price</TableHead>}
              {col("pricePerBale") && <TableHead className="text-end">Price / Bale</TableHead>}
              {col("costProfitBale") && <TableHead className="text-end">Cost Profit / Bale</TableHead>}
              {col("hassanPrice") && <TableHead className="text-end">Hassan's Price</TableHead>}
              {col("hassanProfitBale") && <TableHead className="text-end">Hassan's Profit / Bale</TableHead>}
              {col("hassanProfitTotal") && <TableHead className="text-end">Hassan's Profit</TableHead>}
              {col("costProfitTotal") && <TableHead className="text-end">Cost Profit</TableHead>}
            </TableRow>
          </TableHeader>
          <SalesReportItemsViewTableBody
            col={col}
            expandedItems={expandedItems}
            expandedLocations={expandedLocations}
            formatAmount={formatAmount}
            itemGroups={itemGroups}
            locationColorMap={locationColorMap}
            multipleLocations={multipleLocations}
            toggleItem={toggleItem}
            toggleLocation={toggleLocation}
          />
          <TableFooter className="sticky bottom-0 bg-background border-t">
            <TableRow className="font-semibold">
              <TableCell></TableCell>
              <TableCell>
                Total ({itemGroups.length} item{itemGroups.length !== 1 ? "s" : ""}
                {filterSaleLines(plFilter)})
              </TableCell>
              {col("qty") && <TableCell className="text-end font-mono">{formatNumber(totalQty)}</TableCell>}
              {col("costPrice") && (
                <TableCell className="text-end font-mono text-muted-foreground">
                  {totalQty > 0 ? formatAmount(totalCost / totalQty) : "—"}
                </TableCell>
              )}
              {col("pricePerBale") && (
                <TableCell className="text-end font-mono">
                  {totalQty > 0 ? formatAmount(totalSales / totalQty) : "—"}
                </TableCell>
              )}
              {col("costProfitBale") && (
                <TableCell className={`text-end font-mono ${profitColor(costProfit)}`}>
                  {formatAbsoluteQuantity(totalQty, formatAmount, costProfit)}
                </TableCell>
              )}
              {col("hassanPrice") && (
                <TableCell className="text-end font-mono text-muted-foreground">
                  {renderConfiguredCost(totalQty, formatAmount, totalConfiguredCost)}
                </TableCell>
              )}
              {col("hassanProfitBale") && (
                <TableCell className={`text-end font-mono ${profitColor(configuredProfit)}`}>
                  {formatQuantity(totalQty, formatAmount, configuredProfit)}
                </TableCell>
              )}
              {col("hassanProfitTotal") && (
                <TableCell className={`text-end font-mono ${profitColor(configuredProfit)}`}>
                  {formatAmount(Math.abs(configuredProfit))}
                </TableCell>
              )}
              {col("costProfitTotal") && (
                <TableCell className={`text-end font-mono ${profitColor(costProfit)}`}>
                  {formatAmount(Math.abs(costProfit))}
                </TableCell>
              )}
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </>
  );
}

function filterSaleLines(plFilter: "all" | "gain" | "loss") {
  return plFilter !== "all" ? `, ${plFilter === "gain" ? "gaining" : "losing"} only` : "";
}

function formatQuantity(
  totalQty: number,
  formatAmount: (amount: number | string | null | undefined) => string,
  configuredProfit: number
) {
  return totalQty > 0 ? formatAmount(Math.abs(configuredProfit) / totalQty) : "—";
}

function formatAbsoluteQuantity(
  totalQty: number,
  formatAmount: (amount: number | string | null | undefined) => string,
  costProfit: number
) {
  return totalQty > 0 ? formatAmount(Math.abs(costProfit) / totalQty) : "—";
}

function renderConfiguredCost(
  totalQty: number,
  formatAmount: (amount: number | string | null | undefined) => string,
  totalConfiguredCost: number
) {
  return totalQty > 0 ? formatAmount(totalConfiguredCost / totalQty) : "—";
}
