import { ErpListTable } from "@/erp-core";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ItemMarketAnalysisModel } from "./itemMarketAnalysisModel";
import { MarketGroupRows, MarketItemRows } from "./ItemMarketAnalysisRows";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { itemMarketAnalysisCatalog } from "@/i18n/catalog/item-market-analysis";

function MarketTableHead({ m }: { m: ItemMarketAnalysisModel }) {
  const { t } = useModuleTranslation(itemMarketAnalysisCatalog);
  return (
    <TableHeader>
      <TableRow>
        <TableHead>{t("item-market-analysis.item")}</TableHead>
        {m.multiCompany && <TableHead>{t("item-market-analysis.company")}</TableHead>}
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
        {m.multiCompany && <TableHead>{t("item-market-analysis.topProfitCompany")}</TableHead>}
        <TableHead>{t("item-market-analysis.status")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

export function ItemMarketAnalysisTable({ m }: { m: ItemMarketAnalysisModel }) {
  const { t } = useModuleTranslation(itemMarketAnalysisCatalog);
  return (
    <div className="overflow-x-auto">
      <ErpListTable
        pageKey="market-analysis"
        companyId={m.selectedCompany?.id}
        mobileLayout="cards"
        scrollLabel={t("item-market-analysis.marketPriceAnalysis2")}
      >
        <MarketTableHead m={m} />
        <TableBody>
          {m.isLoading &&
            Array.from({ length: 6 }).map((_, index) => (
              <TableRow key={index}>
                <TableCell colSpan={m.multiCompany ? 13 : 11}>
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ))}

          {!m.isLoading &&
            m.multiCompany &&
            m.visibleGroupedRows.map((group) => <MarketGroupRows key={group.itemKey} group={group} m={m} />)}

          {!m.isLoading &&
            !m.multiCompany &&
            m.visibleRows.map((row) => <MarketItemRows key={`${row.companyId}:${row.stockItemId}`} row={row} m={m} />)}

          {!m.isLoading && (m.multiCompany ? m.groupedRows.length === 0 : m.rows.length === 0) && (
            <TableRow>
              <TableCell colSpan={m.multiCompany ? 13 : 11} className="py-10 text-center text-sm text-muted-foreground">
                {m.columnRules.noMatches
                  ? t("item-market-analysis.noItemsMatchColumn")
                  : t("item-market-analysis.noImportedSoldItems")}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </ErpListTable>
    </div>
  );
}
