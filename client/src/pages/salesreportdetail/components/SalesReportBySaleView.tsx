/**
 * "By Sale" view of the Sales Report Detail page: one expandable row (or
 * mobile card) per sales voucher with its line items underneath.
 *
 * Extracted from SalesReportDetail.tsx during the P1 god-file split. Purely
 * presentational — grouping and P/L filtering live in useSalesReportDetailModel.
 */

import { useSaleStock } from "../useSaleStock";
import { Fragment } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ExpandHeadCell } from "./ExpandHeadCell";
import { ChevronDown, ChevronRight } from "lucide-react";
import { formatNumber } from "@/lib/formatNumber";
import { formatNumericValue, profitColor } from "../utils";
import type { SalesReportBySaleViewProps } from "./SalesReportBySaleViewTypes";

/** Item name that opens its Stock Query in a new tab when the viewer may open it. */
function StockQueryItemName({ href, name }: { href: string | null | undefined; name: string }) {
  if (!href) return <>{name}</>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary underline-offset-4 hover:underline"
    >
      {name}
    </a>
  );
}

export function SalesReportBySaleView({
  voucherGroups,
  allCompanies = false,
  stockQueryHref,
  expandedVouchers,
  toggleVoucher,
  col,
  plFilter,
  formatAmount,
}: SalesReportBySaleViewProps) {
  const stockFor = useSaleStock(voucherGroups, expandedVouchers, allCompanies);
  return (
    <Card>
      <CardContent className="p-0">
        <div className="hidden md:block">
          <Table mobileLayout="cards">
            <TableHeader className="sticky top-0 z-30 bg-background">
              <TableRow>
                <ExpandHeadCell />
                <TableHead className="text-end whitespace-nowrap">Qty in Stock</TableHead>
                <TableHead>Location</TableHead>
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
            <TableBody>
              {voucherGroups.map((vg) => {
                const isExpanded = expandedVouchers.has(vg.voucherId);
                const groupPricePerBale = vg.totalQty > 0 ? vg.totalSales / vg.totalQty : 0;
                const groupCostProfitBale = vg.totalQty > 0 ? vg.costProfit / vg.totalQty : 0;
                const groupHassanProfitBale = vg.totalQty > 0 ? vg.configuredProfit / vg.totalQty : 0;
                return (
                  <Fragment key={vg.voucherId}>
                    <TableRow
                      key={`vr-${vg.voucherId}`}
                      data-testid={`row-voucher-${vg.voucherId}`}
                      className="cursor-pointer bg-muted/30 hover-elevate font-medium"
                      onClick={() => toggleVoucher(vg.voucherId)}
                    >
                      <TableCell className="py-2 pe-0 w-6">
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />
                        )}
                      </TableCell>
                      <TableCell />
                      <TableCell className="py-2 text-sm text-muted-foreground">{vg.locationName}</TableCell>
                      {col("qty") && (
                        <TableCell className="text-end font-mono py-2">{formatNumber(vg.totalQty)}</TableCell>
                      )}
                      {col("costPrice") && (
                        <TableCell className="text-end font-mono py-2 text-muted-foreground">—</TableCell>
                      )}
                      {col("pricePerBale") && (
                        <TableCell className="text-end font-mono py-2 text-muted-foreground">
                          {formatAmount(groupPricePerBale)}
                        </TableCell>
                      )}
                      {col("costProfitBale") && (
                        <TableCell className={`text-end font-mono py-2 ${profitColor(groupCostProfitBale)}`}>
                          {formatAmount(Math.abs(groupCostProfitBale))}
                        </TableCell>
                      )}
                      {col("hassanPrice") && (
                        <TableCell className="text-end font-mono py-2 text-muted-foreground">—</TableCell>
                      )}
                      {col("hassanProfitBale") && (
                        <TableCell className={`text-end font-mono py-2 ${profitColor(groupHassanProfitBale)}`}>
                          {formatAmount(Math.abs(groupHassanProfitBale))}
                        </TableCell>
                      )}
                      {col("hassanProfitTotal") && (
                        <TableCell className={`text-end font-mono py-2 ${profitColor(vg.configuredProfit)}`}>
                          {formatAmount(Math.abs(vg.configuredProfit))}
                        </TableCell>
                      )}
                      {col("costProfitTotal") && (
                        <TableCell className={`text-end font-mono py-2 ${profitColor(vg.costProfit)}`}>
                          {formatAmount(Math.abs(vg.costProfit))}
                        </TableCell>
                      )}
                    </TableRow>
                    {isExpanded &&
                      vg.items.map((item) => {
                        const qty = parseFloat(item.quantity) || 0;
                        const itemSales = parseFloat(String(item.totalSales)) || 0;
                        const pricePerBale = qty > 0 ? itemSales / qty : 0;
                        const itemCostProfit = parseFloat(item.costProfit) || 0;
                        const itemCostProfitBale = qty > 0 ? itemCostProfit / qty : 0;
                        const itemHassanProfitBale = qty > 0 ? item.configuredProfit / qty : 0;
                        const href = stockQueryHref(item);
                        return (
                          <TableRow key={item.id} data-testid={`row-vitem-${item.id}`} className="text-xs bg-muted/10">
                            <TableCell className="py-1 w-6"></TableCell>
                            <TableCell className="text-end font-mono py-1">{stockFor(item)}</TableCell>
                            <TableCell className="py-1 ps-6 text-muted-foreground">
                              <StockQueryItemName href={href} name={item.stockItemName} />
                            </TableCell>
                            {col("qty") && (
                              <TableCell className="text-end font-mono py-1">
                                {formatNumericValue(item.quantity)}
                              </TableCell>
                            )}
                            {col("costPrice") && (
                              <TableCell className="text-end font-mono py-1">{formatAmount(item.costPrice)}</TableCell>
                            )}
                            {col("pricePerBale") && (
                              <TableCell className="text-end font-mono py-1">{formatAmount(pricePerBale)}</TableCell>
                            )}
                            {col("costProfitBale") && (
                              <TableCell className={`text-end font-mono py-1 ${profitColor(itemCostProfitBale)}`}>
                                {formatAmount(Math.abs(itemCostProfitBale))}
                              </TableCell>
                            )}
                            {col("hassanPrice") && (
                              <TableCell className="text-end font-mono py-1">
                                {formatAmount(item.configuredSellingPrice)}
                              </TableCell>
                            )}
                            {col("hassanProfitBale") && (
                              <TableCell className={`text-end font-mono py-1 ${profitColor(itemHassanProfitBale)}`}>
                                {formatAmount(Math.abs(itemHassanProfitBale))}
                              </TableCell>
                            )}
                            {col("hassanProfitTotal") && (
                              <TableCell className={`text-end font-mono py-1 ${profitColor(item.configuredProfit)}`}>
                                {formatAmount(Math.abs(item.configuredProfit))}
                              </TableCell>
                            )}
                            {col("costProfitTotal") && (
                              <TableCell className={`text-end font-mono py-1 ${profitColor(itemCostProfit)}`}>
                                {formatAmount(Math.abs(itemCostProfit))}
                              </TableCell>
                            )}
                          </TableRow>
                        );
                      })}
                  </Fragment>
                );
              })}
            </TableBody>
            {renderTableFooter(voucherGroups, plFilter, col, formatAmount)}
          </Table>
        </div>

        {/* Mobile: by-sale cards */}
        <div className="md:hidden space-y-3 p-3">
          {voucherGroups.map((vg) => {
            const isExpanded = expandedVouchers.has(vg.voucherId);
            const groupPpb = vg.totalQty > 0 ? vg.totalSales / vg.totalQty : 0;
            return (
              <div key={vg.voucherId}>
                <Card
                  className={`cursor-pointer ${isExpanded ? "rounded-b-none border-b-0" : ""}`}
                  onClick={() => toggleVoucher(vg.voucherId)}
                  data-testid={`card-voucher-${vg.voucherId}`}
                >
                  <CardContent className="p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />
                        )}
                        <Badge variant="secondary" className="text-xs font-normal">
                          {vg.items.length} item{vg.items.length !== 1 ? "s" : ""}
                        </Badge>
                      </div>
                      <span className="text-xs text-muted-foreground">{vg.locationName}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-xs">
                      <div>
                        <span className="text-muted-foreground">Qty: </span>
                        <span className="font-mono">{formatNumber(vg.totalQty)}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Price/Bale: </span>
                        <span className="font-mono">{formatAmount(groupPpb)}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Total Sales: </span>
                        <span className="font-mono">{formatAmount(vg.totalSales)}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1 border-t text-xs">
                      <span className={`font-mono font-semibold ${profitColor(vg.configuredProfit)}`}>
                        Hassan's P/L: {formatAmount(Math.abs(vg.configuredProfit))}
                      </span>
                      <span className={`font-mono font-semibold ${profitColor(vg.costProfit)}`}>
                        Cost P/L: {formatAmount(Math.abs(vg.costProfit))}
                      </span>
                    </div>
                  </CardContent>
                </Card>
                {isExpanded && (
                  <div className="border border-t-0 rounded-b-md p-2 space-y-1 bg-muted/10">
                    {vg.items.map((item) => {
                      const qty = parseFloat(item.quantity) || 0;
                      const sales = parseFloat(String(item.totalSales)) || 0;
                      const ppb = qty > 0 ? sales / qty : 0;
                      const href = stockQueryHref(item);
                      return (
                        <div key={item.id} className="text-xs p-1 border-b last:border-b-0">
                          <div className="font-medium">
                            <StockQueryItemName href={href} name={item.stockItemName} />
                          </div>
                          <div className="grid grid-cols-2 gap-1 mt-1">
                            <div>
                              <span className="text-muted-foreground">Qty in Stock </span>
                              <span className="font-mono">{stockFor(item)}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Qty: </span>
                              <span className="font-mono">{formatNumericValue(item.quantity)}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Price/Bale: </span>
                              <span className="font-mono">{formatAmount(ppb)}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Sales: </span>
                              <span className="font-mono">{formatAmount(item.totalSales)}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">H. Price: </span>
                              <span className="font-mono">{formatAmount(item.configuredSellingPrice)}</span>
                            </div>
                            <div className={`font-mono ${profitColor(item.configuredProfit)}`}>
                              Hassan's: {formatAmount(Math.abs(item.configuredProfit))}
                            </div>
                            <div>
                              <span className="text-muted-foreground">Cost Price: </span>
                              <span className="font-mono">{formatAmount(item.costPrice)}</span>
                            </div>
                            <div className={`font-mono ${profitColor(parseFloat(item.costProfit))}`}>
                              Cost P/L: {formatAmount(Math.abs(parseFloat(item.costProfit)))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

function renderTableFooter(
  voucherGroups: SalesReportBySaleViewProps["voucherGroups"],
  plFilter: SalesReportBySaleViewProps["plFilter"],
  col: SalesReportBySaleViewProps["col"],
  formatAmount: SalesReportBySaleViewProps["formatAmount"]
) {
  return (
    <TableFooter className="sticky bottom-0 bg-background border-t">
      <TableRow className="font-semibold">
        <TableCell></TableCell>
        <TableCell />
        <TableCell>
          Total ({voucherGroups.length} sale{voucherGroups.length !== 1 ? "s" : ""}
          {plFilter !== "all" ? `, ${plFilter === "gain" ? "gaining" : "losing"} only` : ""})
        </TableCell>
        {col("qty") && (
          <TableCell className="text-end font-mono">
            {formatNumber(voucherGroups.reduce((s, v) => s + v.totalQty, 0))}
          </TableCell>
        )}
        {col("costPrice") && <TableCell></TableCell>}
        {col("pricePerBale") && <TableCell></TableCell>}
        {col("costProfitBale") && <TableCell></TableCell>}
        {col("hassanPrice") && <TableCell></TableCell>}
        {col("hassanProfitBale") && <TableCell></TableCell>}
        {col("hassanProfitTotal") && (
          <TableCell
            className={`text-end font-mono ${profitColor(voucherGroups.reduce((s, v) => s + v.configuredProfit, 0))}`}
          >
            {formatAmount(Math.abs(voucherGroups.reduce((s, v) => s + v.configuredProfit, 0)))}
          </TableCell>
        )}
        {col("costProfitTotal") && (
          <TableCell
            className={`text-end font-mono ${profitColor(voucherGroups.reduce((s, v) => s + v.costProfit, 0))}`}
          >
            {formatAmount(Math.abs(voucherGroups.reduce((s, v) => s + v.costProfit, 0)))}
          </TableCell>
        )}
      </TableRow>
    </TableFooter>
  );
}
