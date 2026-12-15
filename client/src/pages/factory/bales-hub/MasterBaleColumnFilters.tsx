/**
 * Master Bales column rules. The list is server-paged (50 master bales a page),
 * so every rule, sort and facet list is evaluated by /api/factory/master-bales
 * over the whole company/assigned-location toolbar result before its page.
 * One toolbar serves desktop and phone.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ColumnFilterToolbar } from "@/pages/stock-ledger/columnFilterParts";
import { ServerHeaderFilterMenu, type ServerHeaderState } from "@/pages/stock-ledger/ServerHeaderFilterMenu";
import {
  masterBaleHeaderContract,
  masterBaleHeaderFields,
  masterBaleHeaderKinds,
  masterBaleHeaderLabels,
} from "@shared/factoryBaleListHeaders";
import type { MasterBalePage } from "@shared/factoryMasterBaleContracts";

type ListFilters = {
  companyId: number;
  search: string;
  product: string;
  location: string;
  from: string;
  to: string;
};

/** The list request parameters; without `page`, the company and toolbar scope the column rules belong to. */
function listParams({ companyId, search, product, location, from, to }: ListFilters, page?: number) {
  const params = new URLSearchParams({ expectedCompanyId: String(companyId) });
  if (page) params.set("page", String(page));
  if (search.trim()) params.set("search", search.trim());
  if (product) params.set("productId", product);
  if (location) params.set("locationId", location);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  return params;
}

/**
 * The list request: toolbar, page and column rules. Rules reset when the
 * company or toolbar changes, and a rule change returns to page 1.
 */
export function useMasterBaleListQuery(
  endpoint: string,
  filters: ListFilters,
  page: number,
  setPage: (page: number) => void
) {
  const scope = listParams(filters).toString();
  const [stored, setStored] = useState({ scope, query: "" });
  const rulesQuery = stored.scope === scope ? stored.query : "";
  const query = listParams(filters, page);
  if (rulesQuery) query.set("headerFilters", rulesQuery);
  const rules: ServerHeaderState = {
    query: rulesQuery,
    setQuery: (next: string) => {
      setStored({ scope, query: next });
      setPage(1);
    },
    queryUrl: endpoint + "?" + query.toString(),
  };
  return { query, rules };
}

export function MasterBaleColumnFilters({ rules: state, page }: { rules: ServerHeaderState; page: MasterBalePage }) {
  const { matchingRows: matching, totalRows: total } = page;
  return (
    <div>
      <ColumnFilterToolbar testId="master-bales-column-filters" label="Master bale column filters">
        {masterBaleHeaderFields.map((field) => (
          <ServerHeaderFilterMenu
            key={field}
            field={field}
            contract={masterBaleHeaderContract}
            label={masterBaleHeaderLabels[field]}
            kind={masterBaleHeaderKinds[field]}
            state={state}
            testId={`master-bales-filter-${field}`}
            facetKey="master-bales-header-facet"
            fallbackError="Could not load column values"
          />
        ))}
      </ColumnFilterToolbar>
      {state.query && (
        <div
          className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
          role="status"
          data-testid="master-bales-filtered"
        >
          {matching !== undefined && total !== undefined && (
            <span>{`Showing ${matching} of ${total} master bales.`}</span>
          )}
          <Button type="button" size="sm" variant="ghost" className="h-6 px-2" onClick={() => state.setQuery("")}>
            Clear column filters
          </Button>
        </div>
      )}
    </div>
  );
}
