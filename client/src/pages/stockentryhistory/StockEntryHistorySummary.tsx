/**
 * Stock Entry History summary cards and column rules. The list is server-paged,
 * so every rule and facet list is evaluated by the server over the whole
 * toolbar result before its group count and page. The cards keep the totals
 * of the list without column filters.
 */
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/formatNumber";
import { ColumnFilterToolbar } from "@/pages/stock-ledger/columnFilterParts";
import { ServerHeaderFilterMenu } from "@/pages/stock-ledger/ServerHeaderFilterMenu";
import {
  stockEntryHistoryHeaderContract,
  stockEntryHistoryHeaderFields,
  stockEntryHistoryHeaderKinds,
  stockEntryHistoryHeaderLabels,
} from "@shared/stockEntryHistoryHeaders";
import type { StockEntryHistoryModel } from "./StockEntryHistoryModel";
import { formatDailyNum } from "./utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";

function SummaryCard({ label, value, unit, tone }: { label: string; value: string; unit?: string; tone: string }) {
  return (
    <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border ${tone}`}>
      <span className="text-xs font-semibold">{label}</span>
      <span className="text-sm font-bold tabular-nums">{value}</span>
      {unit && <span className="text-xs opacity-70">{unit}</span>}
    </div>
  );
}

export function StockEntryHistorySummary({ seh }: { seh: StockEntryHistoryModel }) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  const { state, overview } = seh.columnRules;
  const totals = overview ?? seh.firstPage;
  const shown = seh.firstPage?.total ?? seh.groups.length;
  return (
    <>
      <div className="flex items-center gap-2 flex-wrap">
        <SummaryCard
          label={t("stock-items.groups")}
          value={formatCount(totals?.total ?? seh.groups.length)}
          tone="bg-muted text-muted-foreground"
        />
        <SummaryCard
          label={t("stock-items.bales")}
          value={formatCount(totals?.totalBales ?? seh.totalBales)}
          tone="bg-success-soft border-success-soft-border text-success-soft-foreground"
        />
        <SummaryCard
          label={t("stock-items.weight")}
          value={formatDailyNum(totals?.totalWeight ?? seh.totalWeight)}
          unit="kg"
          tone="bg-primary/5 border-primary/20 text-primary"
        />
      </div>
      <ColumnFilterToolbar testId="stock-entry-history-column-filters" label={t("stock-items.stockEntryHistoryColumn")}>
        {stockEntryHistoryHeaderFields.map((field) => (
          <ServerHeaderFilterMenu
            key={field}
            field={field}
            contract={stockEntryHistoryHeaderContract}
            label={stockEntryHistoryHeaderLabels[field]}
            kind={stockEntryHistoryHeaderKinds[field]}
            state={state}
            testId={`stock-entry-history-filter-${field}`}
            facetKey="stock-entry-history-header-facet"
            fallbackError={t("stock-items.couldNotLoadColumn")}
          />
        ))}
      </ColumnFilterToolbar>
      {state.query && (
        <div
          className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
          role="status"
          data-testid="stock-entry-history-filtered"
        >
          <span>
            {t("stock-items.showingOfGroupsThe", {
              shown: formatCount(shown),
              total: formatCount(overview?.total ?? shown),
            })}
          </span>
          <Button type="button" size="sm" variant="ghost" className="h-6 px-2" onClick={() => state.setQuery("")}>
            {t("stock-items.clearColumnFilters")}
          </Button>
        </div>
      )}
    </>
  );
}
