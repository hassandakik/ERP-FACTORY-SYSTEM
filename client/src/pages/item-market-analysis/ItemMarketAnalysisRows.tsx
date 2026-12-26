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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { itemMarketAnalysisCatalog } from "@/i18n/catalog/item-market-analysis";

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
  const { t } = useModuleTranslation(itemMarketAnalysisCatalog);
  const mixedCurrency = f.purchaseCurrencies.length > 1;
  return (
    <>
      <TableCell className="text-end tabular-nums">{formatNumber(f.importCount)}</TableCell>
      <TableCell className="text-end tabular-nums">{formatNumber(f.importedQty)}</TableCell>
      <TableCell className="text-end tabular-nums">
        {mixedCurrency ? (
          <span className="text-xs text-muted-foreground">{t("item-market-analysis.mixedCurrencies")}</span>
        ) : (
          formatNativePurchase(
            m.includeOffloadingCost ? f.purchaseValueWithOffloading : f.purchaseValue,
            f.purchaseCurrencies
          )
        )}
      </TableCell>
      <TableCell className="text-end tabular-nums">
        {formatNativePurchase(
          m.includeOffloadingCost ? f.weightedPurchaseCostWithOffloading : f.weightedPurchaseCost,
          f.purchaseCurrencies
        )}
      </TableCell>
      <TableCell className="text-end tabular-nums">{formatNumber(f.soldQty)}</TableCell>
      <TableCell className="text-end tabular-nums">{m.formatAmount(f.avgSellingPrice)}</TableCell>
      <TableCell className="text-end tabular-nums">{m.formatAmount(f.revenue)}</TableCell>
      <TableCell
        className={`text-end font-medium tabular-nums ${
          f.profit < 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground"
        }`}
      >
        {m.formatAmount(f.profit)}
      </TableCell>
      <TableCell className="text-end tabular-nums">{f.marginPct.toFixed(1)}%</TableCell>
    </>
  );
}

function TopProfitCompany({ group, m }: { group: MarketGroup; m: ItemMarketAnalysisModel }) {
  const { t } = useModuleTranslation(itemMarketAnalysisCatalog);
  const topCompany = m.topProfitCompanyByItem.get(group.itemKey);
  const topProfitClass = "text-success-soft-foreground";
  if (topCompany?.kind === "equal") return <span className="font-medium">{t("item-market-analysis.equal")}</span>;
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
  return <span className="text-muted-foreground">{t("item-market-analysis.none")}</span>;
}

function CompanyBreakdownHead({ m }: { m: ItemMarketAnalysisModel }) {
  const { t } = useModuleTranslation(itemMarketAnalysisCatalog);
  return (
    <TableHeader>
      <TableRow>
        <TableHead>{t("item-market-analysis.company")}</TableHead>
        <TableHead className="text-end">{t("item-market-analysis.imports")}</TableHead>
        <TableHead className="text-end">{t("item-market-analysis.importedQty")}</TableHead>
        <TableHead className="text-end">
          {m.includeOffloadingCost
            ? t("item-market-analysis.purchaseOffloading")
            : t("item-market-analysis.purchaseValue")}
        </TableHead>
        <TableHead className="text-end">
          {m.includeOffloadingCost
            ? t("item-market-analysis.avgCostOffloading")
            : t("item-market-analysis.avgPurchase")}
        </TableHead>
        <TableHead className="text-end">{t("item-market-analysis.soldQty")}</TableHead>
        <TableHead className="text-end">{t("item-market-analysis.avgSell")}</TableHead>
        <TableHead className="text-end">{t("item-market-analysis.revenue")}</TableHead>
        <TableHead className="text-end">{t("item-market-analysis.profit")}</TableHead>
        <TableHead className="text-end">{t("item-market-analysis.margin")}</TableHead>
        <TableHead>{t("item-market-analysis.status")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function CompanyBreakdownRows({ group, m }: { group: MarketGroup; m: ItemMarketAnalysisModel }) {
  const { t } = useModuleTranslation(itemMarketAnalysisCatalog);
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
                {t("item-market-analysis.noImportSales")}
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
  const { tNode, t } = useModuleTranslation(itemMarketAnalysisCatalog);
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
            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
            {tNode("item-market-analysis.companies", { count: m.selectedCompanyNames.length })}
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
              <div className="mb-2 text-xs font-medium text-muted-foreground">
                {tNode("item-market-analysis.companyBreakdown", { name: group.name })}
              </div>
              <div className="overflow-x-auto rounded-md border">
                <ErpListTable
                  pageKey="market-company-breakdown"
                  companyId={m.selectedCompany?.id}
                  showDensityControl={false}
                  scrollLabel={t("item-market-analysis.marketCompanyBreakdown")}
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
              <ChevronRight className="h-4 w-4 shrink-0 rtl:-scale-x-100" />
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
