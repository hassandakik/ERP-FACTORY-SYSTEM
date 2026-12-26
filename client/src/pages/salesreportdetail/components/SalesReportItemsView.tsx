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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";
import { type ItemGroup } from "@/pages/salesreportdetail/types";

import { type JSX } from "react";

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
  const { tNode } = useModuleTranslation(salesReportCatalog);
  function renderItemTotals() {
    return (
      <TableFooter className="sticky bottom-0 bg-background border-t">
        <TableRow className="font-semibold">
          <TableCell></TableCell>
          <TableCell>
            {tNode("sales-report.totalItems", { count: itemGroups.length, filterSaleLines: filterSaleLines(plFilter) })}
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
    );
  }
  return (
    <>
      <div className="hidden md:block">
        <ItemsByLocationTable
          col={col}
          expandedItems={expandedItems}
          expandedLocations={expandedLocations}
          formatAmount={formatAmount}
          itemGroups={itemGroups}
          locationColorMap={locationColorMap}
          multipleLocations={multipleLocations}
          toggleItem={toggleItem}
          toggleLocation={toggleLocation}
          renderItemTotals={renderItemTotals}
        />
      </div>
    </>
  );
}

function ItemsByLocationTable({
  col,
  expandedItems,
  expandedLocations,
  formatAmount,
  itemGroups,
  locationColorMap,
  multipleLocations,
  toggleItem,
  toggleLocation,
  renderItemTotals,
}: {
  col: (
    id:
      | "qty"
      | "costPrice"
      | "hassanPrice"
      | "pricePerBale"
      | "costProfitBale"
      | "hassanProfitBale"
      | "costProfitTotal"
      | "hassanProfitTotal"
  ) => boolean;
  expandedItems: Set<string>;
  expandedLocations: Set<string>;
  formatAmount: (amount: number | string | null | undefined) => string;
  itemGroups: ItemGroup[];
  locationColorMap: Map<string, { dot: string; text: string; badge: string }>;
  multipleLocations: boolean;
  toggleItem: (key: string) => void;
  toggleLocation: (key: string) => void;
  renderItemTotals: () => JSX.Element;
}) {
  const { t } = useModuleTranslation(salesReportCatalog);
  return (
    <Table mobileLayout="cards">
      <TableHeader className="sticky top-0 z-30 bg-background">
        <TableRow>
          <ExpandHeadCell />
          <TableHead>{t("sales-report.itemLocation")}</TableHead>
          {col("qty") && <TableHead className="text-end">{t("sales-report.qty")}</TableHead>}
          {col("costPrice") && <TableHead className="text-end">{t("sales-report.costPrice")}</TableHead>}
          {col("pricePerBale") && <TableHead className="text-end">{t("sales-report.priceBale")}</TableHead>}
          {col("costProfitBale") && <TableHead className="text-end">{t("sales-report.costProfitBale")}</TableHead>}
          {col("hassanPrice") && <TableHead className="text-end">{t("sales-report.hassanSPrice")}</TableHead>}
          {col("hassanProfitBale") && <TableHead className="text-end">{t("sales-report.hassanSProfitBale")}</TableHead>}
          {col("hassanProfitTotal") && <TableHead className="text-end">{t("sales-report.hassanSProfit")}</TableHead>}
          {col("costProfitTotal") && <TableHead className="text-end">{t("sales-report.costProfit")}</TableHead>}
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
      {renderItemTotals()}
    </Table>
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
