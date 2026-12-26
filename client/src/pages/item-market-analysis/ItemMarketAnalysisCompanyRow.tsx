// Extracted from ./ItemMarketAnalysisTable.tsx
import { Fragment } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import { StatusBadge, formatNativePurchase, SalePriceBreakdown } from "./itemMarketAnalysisParts";
import type { ItemMarketAnalysisModel } from "./itemMarketAnalysisModel";
import type { MarketRow } from "@/pages/item-market-analysis/itemMarketAnalysisParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { itemMarketAnalysisCatalog } from "@/i18n/catalog/item-market-analysis";

export function ItemMarketAnalysisCompanyRow({
  m,
  salePriceExpanded,
  salePriceKey,
  row,
  rowMixedCurrency,
}: {
  m: { m: ItemMarketAnalysisModel }["m"];
  salePriceExpanded: boolean;
  salePriceKey: string;
  row: MarketRow;
  rowMixedCurrency: boolean;
}) {
  return (
    <Fragment>
      <TableRow>
        <TableCell>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 px-2"
            onClick={() => m.setExpandedSalePriceKey(salePriceExpanded ? null : salePriceKey)}
          >
            {salePriceExpanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
            )}
            <span className="font-medium">{row.companyName}</span>
          </Button>
        </TableCell>
        <SaleValueCell row={row} />
        <TableCell className="text-end tabular-nums">{formatNumber(row.importedQty)}</TableCell>
        <TableCell className="text-end tabular-nums">
          {rowMixedCurrency ? (
            <MixedCurrencies />
          ) : (
            formatNativePurchase(
              m.includeOffloadingCost ? row.purchaseValueWithOffloading : row.purchaseValue,
              row.purchaseCurrencies
            )
          )}
        </TableCell>
        <TableCell className="text-end tabular-nums">
          {formatNativePurchase(
            m.includeOffloadingCost ? row.weightedPurchaseCostWithOffloading : row.weightedPurchaseCost,
            row.purchaseCurrencies
          )}
        </TableCell>
        <TableCell className="text-end tabular-nums">{formatNumber(row.soldQty)}</TableCell>
        <TableCell className="text-end tabular-nums">{m.formatAmount(row.avgSellingPrice)}</TableCell>
        <TableCell className="text-end tabular-nums">{m.formatAmount(row.revenue)}</TableCell>
        <TableCell
          className={`text-end font-medium tabular-nums ${
            row.profit < 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground"
          }`}
        >
          {m.formatAmount(row.profit)}
        </TableCell>
        <TableCell className="text-end tabular-nums">{row.marginPct.toFixed(1)}%</TableCell>
        <TableCell>
          <StatusBadge status={row.marketStatus} />
        </TableCell>
      </TableRow>
      {salePriceExpanded && (
        <TableRow>
          <TableCell colSpan={11} className="bg-muted/10 p-3">
            <SalePriceBreakdown
              companyId={row.companyId}
              stockItemId={row.stockItemId}
              startDate={m.period.fromDate}
              endDate={m.period.toDate}
            />
          </TableCell>
        </TableRow>
      )}
    </Fragment>
  );
}

function SaleValueCell({ row }: { row: MarketRow }) {
  return <TableCell className="text-end tabular-nums">{formatNumber(row.importCount)}</TableCell>;
}

function MixedCurrencies() {
  const { t } = useModuleTranslation(itemMarketAnalysisCatalog);
  return <span className="text-xs text-muted-foreground">{t("item-market-analysis.mixedCurrencies")}</span>;
}
