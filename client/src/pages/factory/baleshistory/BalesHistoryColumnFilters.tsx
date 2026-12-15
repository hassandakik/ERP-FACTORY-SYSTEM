/**
 * Bales History column rules. The list is server-paged (100 bales a page), so
 * every rule, sort and facet list is evaluated by /api/factory/bales over the
 * whole company-scoped toolbar result before the count and the page. One
 * toolbar serves desktop and phone.
 */
import { Button } from "@/components/ui/button";
import { ColumnFilterToolbar } from "@/pages/stock-ledger/columnFilterParts";
import { ServerHeaderFilterMenu, type ServerHeaderState } from "@/pages/stock-ledger/ServerHeaderFilterMenu";
import {
  baleHistoryHeaderContract,
  baleHistoryHeaderFields,
  baleHistoryHeaderKinds,
  baleHistoryHeaderLabels,
} from "@shared/factoryBaleListHeaders";

export function BalesHistoryColumnFilters({
  rules: { state, unfilteredTotal },
  shown,
}: {
  rules: { state: ServerHeaderState; unfilteredTotal: number | null };
  shown: number;
}) {
  const all = unfilteredTotal ?? shown;
  return (
    <div className="px-3 pt-2">
      <ColumnFilterToolbar testId="bales-history-column-filters" label="Bale column filters">
        {baleHistoryHeaderFields.map((field) => (
          <ServerHeaderFilterMenu
            key={field}
            field={field}
            contract={baleHistoryHeaderContract}
            label={baleHistoryHeaderLabels[field]}
            kind={baleHistoryHeaderKinds[field]}
            state={state}
            testId={`bales-history-filter-${field}`}
            facetKey="bales-history-header-facet"
            fallbackError="Could not load column values"
          />
        ))}
      </ColumnFilterToolbar>
      {state.query && (
        <div
          className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
          role="status"
          data-testid="bales-history-filtered"
        >
          <span>{`Showing ${shown} of ${all} bales. The overview cards keep the list without column filters.`}</span>
          <Button type="button" size="sm" variant="ghost" className="h-6 px-2" onClick={() => state.setQuery("")}>
            Clear column filters
          </Button>
        </div>
      )}
    </div>
  );
}
