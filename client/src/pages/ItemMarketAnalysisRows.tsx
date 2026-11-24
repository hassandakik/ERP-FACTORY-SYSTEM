// Extracted from ./ItemMarketAnalysisTable.tsx: the item rows (single company) and item groups (several companies).
import { Fragment } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { ErpListTable } from "@/erp-core";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/formatNumber";
import { StatusBadge, formatNativePurchase, SalePriceBreakdown, type MarketRow } from "./itemMarketAnalysisParts";
import type { ItemMarketAnalysisModel } from "./itemMarketAnalysisModel";
import { ItemMarketAnalysisCompanyRow } from "./ItemMarketAnalysisCompanyRow";

type MarketGroup = ItemMarketAnalysisModel["visibleGroupedRows"][number];
type Figures = Pick<
  MarketRow,
  | "importCount"
  | "importedQty"
  | "purchaseValue"
  | "purchaseValueWithOffloading"
  | "weightedPurchaseCost"
  | "weightedPurchaseCostWithOffloading"
  | "purchaseCurrencies"
  | "soldQty"
  | "avgSellingPrice"
  | "revenue"
  | "profit"
  | "marginPct"
>;

/** Imports, purchase, sales, profit and margin cells, shared by item rows and item groups. */
function MarketFigureCells({ f, m }: { f: Figures; m: ItemMarketAnalysisModel }) {
  const mixedCurrency = f.purchaseCurrencies.length > 1;
  return (
    <>
      <TableCell className="text-right tabular-nums">{formatNumber(f.importCount)}</TableCell>
      <TableCell className="text-right tabular-nums">{formatNumber(f.importedQty)}</TableCell>
      <TableCell className="text-right tabular-nums">
        {mixedCurrency ? (
          <span className="text-xs text-muted-foreground">Mixed currencies</span>
        ) : (
          formatNativePurchase(
            m.includeOffloadingCost ? f.purchaseValueWithOffloading : f.purchaseValue,
            f.purchaseCurrencies
          )
        )}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {formatNativePurchase(
          m.includeOffloadingCost ? f.weightedPurchaseCostWithOffloading : f.weightedPurchaseCost,
          f.purchaseCurrencies
        )}
      </TableCell>
      <TableCell className="text-right tabular-nums">{formatNumber(f.soldQty)}</TableCell>
      <TableCell className="text-right tabular-nums">{m.formatAmount(f.avgSellingPrice)}</TableCell>
      <TableCell className="text-right tabular-nums">{m.formatAmount(f.revenue)}</TableCell>
      <TableCell
        className={`text-right font-medium tabular-nums ${
          f.profit < 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"
        }`}
      >
        {m.formatAmount(f.profit)}
      </TableCell>
      <TableCell className="text-right tabular-nums">{f.marginPct.toFixed(1)}%</TableCell>
    </>
  );
}

function TopProfitCompany({ group, m }: { group: MarketGroup; m: ItemMarketAnalysisModel }) {
  const topCompany = m.topProfitCompanyByItem.get(group.itemKey);
  const topProfitClass = "text-emerald-600 dark:text-emerald-400";
  if (topCompany?.kind === "equal") return <span className="font-medium">Equal</span>;
  if (topCompany?.kind === "winner") {
    return (
      <div>
        <div className="font-medium">{topCompany.companyName}</div>
        <div className={`text-xs tabular-nums ${topProfitClass}`}>
          {m.formatAmount(topCompany.profit)} · {topCompany.marginPct.toFixed(1)}%
        </div>
      </div>
    );
  }
  return <span className="text-muted-foreground">None</span>;
}

function CompanyBreakdownHead({ m }: { m: ItemMarketAnalysisModel }) {
  return (
    <TableHeader>
      <TableRow>
        <TableHead>Company</TableHead>
        <TableHead className="text-right">Imports</TableHead>
        <TableHead className="text-right">Imported Qty</TableHead>
        <TableHead className="text-right">
          {m.includeOffloadingCost ? "Purchase + Offloading" : "Purchase Value"}
        </TableHead>
        <TableHead className="text-right">
          {m.includeOffloadingCost ? "Avg Cost + Offloading" : "Avg Purchase"}
        </TableHead>
        <TableHead className="text-right">Sold Qty</TableHead>
        <TableHead className="text-right">Avg Sell</TableHead>
        <TableHead className="text-right">Revenue</TableHead>
        <TableHead className="text-right">Profit</TableHead>
        <TableHead className="text-right">Margin</TableHead>
        <TableHead>Status</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function CompanyBreakdownRows({ group, m }: { group: MarketGroup; m: ItemMarketAnalysisModel }) {
  return (
    <>
      {m.selectedCompanyNames.map((company) => {
        const row = group.companyRows.find((entry) => entry.companyId === company.id);
        if (!row) {
          return (
            <TableRow key={company.id}>
              <TableCell>
                <div className="font-medium">{company.name}</div>
              </TableCell>
              <TableCell colSpan={10} className="text-center text-xs text-muted-foreground">
                No import or sales activity for this item code in the selected period.
              </TableCell>
            </TableRow>
          );
        }

        const rowMixedCurrency = row.purchaseCurrencies.length > 1;
        const salePriceKey = `${company.id}:${row.stockItemId}`;
        const salePriceExpanded = m.expandedSalePriceKey === salePriceKey;

        return (
          <ItemMarketAnalysisCompanyRow
            key={company.id}
            m={m}
            salePriceExpanded={salePriceExpanded}
            salePriceKey={salePriceKey}
            row={row}
            rowMixedCurrency={rowMixedCurrency}
          />
        );
      })}
    </>
  );
}

export function MarketGroupRows({ group, m }: { group: MarketGroup; m: ItemMarketAnalysisModel }) {
  const expanded = m.expandedItemCode === group.itemKey;

  return (
    <Fragment>
      <TableRow data-testid={`row-item-market-group-${group.itemKey}`}>
        <TableCell>
          <div className="max-w-[260px] truncate font-medium">{group.name}</div>
        </TableCell>
        <TableCell>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 px-2"
            onClick={() => {
              m.setExpandedItemCode(expanded ? null : group.itemKey);
              m.setExpandedSalePriceKey(null);
            }}
            data-testid={`button-item-market-expand-${group.itemKey}`}
          >
            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            {m.selectedCompanyNames.length} Companies
          </Button>
        </TableCell>
        <MarketFigureCells f={group} m={m} />
        <TableCell>
          <TopProfitCompany group={group} m={m} />
        </TableCell>
        <TableCell>
          <StatusBadge status={group.marketStatus} />
        </TableCell>
      </TableRow>

      {expanded && (
        <TableRow key={`${group.itemKey}:companies`}>
          <TableCell colSpan={13} className="bg-muted/20 p-0">
            <div className="p-3">
              <div className="mb-2 text-xs font-medium text-muted-foreground">Company breakdown for {group.name}</div>
              <div className="overflow-x-auto rounded-md border">
                <ErpListTable
                  pageKey="market-company-breakdown"
                  companyId={m.selectedCompany?.id}
                  showDensityControl={false}
                  scrollLabel="Market company breakdown"
                >
                  <CompanyBreakdownHead m={m} />
                  <TableBody>
                    <CompanyBreakdownRows group={group} m={m} />
                  </TableBody>
                </ErpListTable>
              </div>
            </div>
          </TableCell>
        </TableRow>
      )}
    </Fragment>
  );
}

export function MarketItemRows({ row, m }: { row: MarketRow; m: ItemMarketAnalysisModel }) {
  const rowKey = `${row.companyId}:${row.stockItemId}`;
  const salePriceExpanded = m.expandedSalePriceKey === rowKey;

  return (
    <Fragment>
      <TableRow data-testid={`row-item-market-${row.companyId}-${row.stockItemId}`}>
        <TableCell>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 max-w-[280px] gap-1.5 px-2"
            onClick={() => m.setExpandedSalePriceKey(salePriceExpanded ? null : rowKey)}
          >
            {salePriceExpanded ? (
              <ChevronDown className="h-4 w-4 shrink-0" />
            ) : (
              <ChevronRight className="h-4 w-4 shrink-0" />
            )}
            <span className="truncate font-medium">{row.name}</span>
          </Button>
        </TableCell>
        <MarketFigureCells f={row} m={m} />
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
