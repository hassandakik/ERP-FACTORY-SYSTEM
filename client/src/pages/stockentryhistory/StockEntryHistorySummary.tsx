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
  const { state, overview } = seh.columnRules;
  const totals = overview ?? seh.firstPage;
  const shown = seh.firstPage?.total ?? seh.groups.length;
  return (
    <>
      <div className="flex items-center gap-2 flex-wrap">
        <SummaryCard
          label="Groups"
          value={formatCount(totals?.total ?? seh.groups.length)}
          tone="bg-muted text-muted-foreground"
        />
        <SummaryCard
          label="Bales"
          value={formatCount(totals?.totalBales ?? seh.totalBales)}
          tone="bg-success-soft border-success-soft-border text-success-soft-foreground"
        />
        <SummaryCard
          label="Weight"
          value={formatDailyNum(totals?.totalWeight ?? seh.totalWeight)}
          unit="kg"
          tone="bg-primary/5 border-primary/20 text-primary"
        />
      </div>
      <ColumnFilterToolbar testId="stock-entry-history-column-filters" label="Stock entry history column filters">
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
            fallbackError="Could not load column values"
          />
        ))}
      </ColumnFilterToolbar>
      {state.query && (
        <div
          className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
          role="status"
          data-testid="stock-entry-history-filtered"
        >
          <span>{`Showing ${formatCount(shown)} of ${formatCount(overview?.total ?? shown)} groups. The summary cards keep the list without column filters.`}</span>
          <Button type="button" size="sm" variant="ghost" className="h-6 px-2" onClick={() => state.setQuery("")}>
            Clear column filters
          </Button>
        </div>
      )}
    </>
  );
}
