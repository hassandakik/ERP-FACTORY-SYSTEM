/**
 * "By Sale" view of the Sales Report Detail page: one expandable row (or
 * mobile card) per sales voucher with its line items underneath.
 *
 * Extracted from SalesReportDetail.tsx during the P1 god-file split. Purely
 * presentational — grouping and P/L filtering live in useSalesReportDetailModel.
 */

import { useSaleStock } from "../useSaleStock";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ChevronDown, ChevronRight } from "lucide-react";
import { formatNumber } from "@/lib/format";
import { formatNumericValue, profitColor } from "../utils";
import { SaleVouchersTable } from "./SaleVouchersTable";
import { StockQueryItemName } from "./StockQueryItemName";
import type { SalesReportBySaleViewProps } from "./SalesReportBySaleViewTypes";
import { usePartnerTexts } from "@/hooks/usePartnerName";
import { PartnerProfit } from "./PartnerProfit";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";
import { type VoucherGroup } from "@/pages/salesreportdetail/types";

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
  const { t, tNode, partner } = usePartnerTexts(salesReportCatalog);
  const stockFor = useSaleStock(voucherGroups, expandedVouchers, allCompanies);
  return (
    <Card>
      <CardContent className="p-0">
        <div className="hidden md:block">
          <SaleVouchersTable
            {...{
              voucherGroups,
              expandedVouchers,
              toggleVoucher,
              stockFor,
              stockQueryHref,
              col,
              plFilter,
              formatAmount,
            }}
          />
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
                          {tNode("sales-report.items2", { count: vg.items.length })}
                        </Badge>
                      </div>
                      <span className="text-xs text-muted-foreground">{vg.locationName}</span>
                    </div>
                    <VoucherGroupTotals vg={vg} formatAmount={formatAmount} groupPpb={groupPpb} />
                    <div className="flex items-center justify-between gap-2 pt-1 border-t text-xs">
                      <PartnerProfit amount={vg.configuredProfit} formatAmount={formatAmount} total />
                      <span className={`font-mono font-semibold ${profitColor(vg.costProfit)}`}>
                        {tNode("sales-report.costPL", { abs: formatAmount(Math.abs(vg.costProfit)) })}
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
                              <span className="text-muted-foreground">{t("sales-report.qtyInStock")} </span>
                              <span className="font-mono">{stockFor(item)}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">{t("sales-report.qty2")} </span>
                              <span className="font-mono">{formatNumericValue(item.quantity)}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Price/Bale: </span>
                              <span className="font-mono">{formatAmount(ppb)}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">{t("sales-report.sales")} </span>
                              <span className="font-mono">{formatAmount(item.totalSales)}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">{t("sales-report.hPrice", partner)} </span>
                              <span className="font-mono">{formatAmount(item.configuredSellingPrice)}</span>
                            </div>
                            <PartnerProfit amount={item.configuredProfit} formatAmount={formatAmount} />
                            <div>
                              <span className="text-muted-foreground">{t("sales-report.costPrice2")} </span>
                              <span className="font-mono">{formatAmount(item.costPrice)}</span>
                            </div>
                            <div className={`font-mono ${profitColor(parseFloat(item.costProfit))}`}>
                              {tNode("sales-report.costPL", {
                                abs: formatAmount(Math.abs(parseFloat(item.costProfit))),
                              })}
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

function VoucherGroupTotals({
  vg,
  formatAmount,
  groupPpb,
}: {
  vg: VoucherGroup;
  formatAmount: (amount: number | string | null | undefined) => string;
  groupPpb: number;
}) {
  const { t } = useModuleTranslation(salesReportCatalog);
  return (
    <div className="grid grid-cols-2 gap-1 text-xs">
      <div>
        <span className="text-muted-foreground">{t("sales-report.qty2")} </span>
        <span className="font-mono">{formatNumber(vg.totalQty)}</span>
      </div>
      <div>
        <span className="text-muted-foreground">Price/Bale: </span>
        <span className="font-mono">{formatAmount(groupPpb)}</span>
      </div>
      <div>
        <span className="text-muted-foreground">{t("sales-report.totalSales2")} </span>
        <span className="font-mono">{formatAmount(vg.totalSales)}</span>
      </div>
    </div>
  );
}
