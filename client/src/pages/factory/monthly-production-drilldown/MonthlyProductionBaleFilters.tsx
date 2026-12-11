import { ColumnFilterMenu, type ColumnFilterOptionsPage } from "@/components/ui/column-filter-menu";
import { fetchContinuousJson } from "@/lib/continuousListClient";
import { API } from "@/lib/api/endpoints";
import { Button } from "@/components/ui/button";
import { ColumnFilterToolbar } from "@/pages/stock-ledger/columnFilterParts";
import {
  monthlyBaleContract,
  monthlyBaleFields,
  monthlyBaleHeaderKinds,
  type MonthlyBaleField,
  type MonthlyBaleHeaders,
} from "@shared/monthlyProductionBaleHeaders";
import type { useFactoryMonthlyProductionBalesState } from "./useFactoryMonthlyProductionBalesState";

type State = ReturnType<typeof useFactoryMonthlyProductionBalesState>;
const labels: Record<MonthlyBaleField, string> = {
  date: "Date",
  product: "Product",
  quantity: "Qty",
  weight: "Weight (kg)",
  reference: "Reference number",
  code: "Bale code",
  categoryGrade: "Category / grade",
  location: "Location",
  status: "Status",
};
export function MonthlyProductionBaleFilters({ state }: { state: State }) {
  const contract = monthlyBaleContract(state.view);
  const headers = contract.parse(state.headerFilters || undefined) ?? contract.empty;
  function save(next: MonthlyBaleHeaders) {
    if (!contract.fits(next)) return "Too many selected values.";
    state.setHeaderFilters(contract.encode(next) ?? "");
  }
  return (
    <div className="space-y-2">
      <ColumnFilterToolbar testId="monthly-production-bale-filters" label="Bale column filters">
        {monthlyBaleFields(state.view).map((field) => (
          <ColumnFilterMenu
            key={field}
            label={labels[field]}
            testId={`monthly-production-bale-filter-${field}`}
            selection={headers.filters[field]}
            condition={{
              kind: monthlyBaleHeaderKinds[field],
              current: headers.conditions?.[field],
              save: (condition) => {
                const next = {
                  ...headers,
                  filters: { ...headers.filters },
                  conditions: { ...headers.conditions, [field]: condition },
                };
                delete next.filters[field];
                return save(next);
              },
            }}
            sort={headers.sort?.field === field ? headers.sort.direction : undefined}
            onApply={(selection) => {
              const next = { ...headers, filters: { ...headers.filters }, conditions: { ...headers.conditions } };
              if (selection) next.filters[field] = selection;
              else delete next.filters[field];
              delete next.conditions[field];
              return save(next);
            }}
            onSort={(direction) => save({ ...headers, sort: direction ? { field, direction } : undefined })}
            queryKey={["monthly-production-bale-facet", state.filterScope, state.headerFilters, field]}
            loadOptions={async (search, offset, signal) => {
              const params = new URLSearchParams(state.facetParams);
              params.set("headerField", field);
              params.set("headerSearch", search);
              params.set("headerOffset", String(offset));
              if (state.headerFilters) params.set("headerFilters", state.headerFilters);
              return fetchContinuousJson<ColumnFilterOptionsPage>(
                API.factory.monthlyProductionMatrixBales.path + "?" + params.toString(),
                {
                  signal,
                  fallbackError: "Could not load column values",
                }
              );
            }}
          />
        ))}
      </ColumnFilterToolbar>
      {state.headerFilters && state.data && (
        <div
          className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
          role="status"
          data-testid="monthly-production-bale-filtered"
        >
          <span>
            Matching {state.data.totalRows} of {state.data.unfilteredRows ?? state.data.totalRows}. Total produced bales
            still covers the full selected period.
          </span>
          <Button type="button" size="sm" variant="ghost" onClick={() => state.setHeaderFilters("")}>
            Clear column filters
          </Button>
        </div>
      )}
    </div>
  );
}
