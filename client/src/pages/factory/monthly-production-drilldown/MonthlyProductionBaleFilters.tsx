import { labelSet } from "@/i18n/labelSet";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

type State = ReturnType<typeof useFactoryMonthlyProductionBalesState>;
const labels: Record<MonthlyBaleField, string> = labelSet(
  {
    date: "factory-production.date",
    product: "factory-production.product",
    quantity: "factory-production.qty",
    weight: "factory-production.weightKg2",
    reference: "factory-production.referenceNumber2",
    code: "factory-production.baleCode",
    categoryGrade: "factory-production.categoryGrade",
    location: "factory-production.location",
    status: "factory-production.status",
  },
  factoryProductionText
);
export function MonthlyProductionBaleFilters({ state }: { state: State }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const contract = monthlyBaleContract(state.view);
  const headers = contract.parse(state.headerFilters || undefined) ?? contract.empty;
  function save(next: MonthlyBaleHeaders) {
    if (!contract.fits(next)) return t("factory-production.tooManySelectedValues");
    state.setHeaderFilters(contract.encode(next) ?? "");
  }
  return (
    <div className="space-y-2">
      <ColumnFilterToolbar testId="monthly-production-bale-filters" label={t("factory-production.baleColumnFilters")}>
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
                  fallbackError: t("factory-production.couldNotLoadColumn"),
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
          <MatchingOfTotalProducedSection totals={state.data} />
          <Button type="button" size="sm" variant="ghost" onClick={() => state.setHeaderFilters("")}>
            {t("factory-production.clearColumnFilters")}
          </Button>
        </div>
      )}
    </div>
  );
}

function MatchingOfTotalProducedSection({ totals }: { totals: NonNullable<State["data"]> }) {
  const { tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <span>
      {tNode("factory-production.matchingOfTotalProduced", {
        totalRows: totals.totalRows,
        unfilteredRows: totals.unfilteredRows ?? totals.totalRows,
      })}
    </span>
  );
}
