import { ColumnFilterMenu, type ColumnFilterOptionsPage } from "@/components/ui/column-filter-menu";
import { getJson } from "./retailInventoryTypes";
import {
  retailStockCountHistoryContract,
  retailStockCountHistoryKinds,
  type RetailStockCountHistoryField,
} from "@shared/retailStockCountHistoryHeaders";
import type { HeaderSelection } from "@shared/columnHeaderFilters";
import type { useRetailStockCountState } from "./useRetailStockCountState";

type State = ReturnType<typeof useRetailStockCountState>;
const labels: Record<RetailStockCountHistoryField, string> = {
  session: "Session",
  status: "Status",
  location: "Location",
  created: "Created",
  lines: "Lines",
  counted: "Counted",
  variance: "Variance Units",
  finalized: "Finalized",
};

export function RetailStockCountHistoryFilter({
  state,
  scope,
  field,
}: {
  state: State;
  scope: "sessions" | "report";
  field: RetailStockCountHistoryField;
}) {
  const encoded = scope === "sessions" ? state.sessionHeaders : state.reportHeaders;
  const setEncoded = scope === "sessions" ? state.setSessionHeaders : state.setReportHeaders;
  const headers = retailStockCountHistoryContract.parse(encoded || undefined) ?? retailStockCountHistoryContract.empty;
  function save(next: typeof headers) {
    if (!retailStockCountHistoryContract.fits(next)) return "Too many selected values.";
    setEncoded(retailStockCountHistoryContract.encode(next) ?? "");
  }
  function apply(selection?: HeaderSelection) {
    const next = { ...headers, filters: { ...headers.filters }, conditions: { ...headers.conditions } };
    delete next.conditions?.[field];
    if (selection) next.filters[field] = selection;
    else delete next.filters[field];
    return save(next);
  }
  return (
    <ColumnFilterMenu
      label={labels[field]}
      testId={`stock-count-${scope}-${field}`}
      selection={headers.filters[field]}
      condition={{
        kind: retailStockCountHistoryKinds[field],
        strictComparisons: true,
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
      onApply={apply}
      onSort={(direction) => save({ ...headers, sort: direction ? { field, direction } : undefined })}
      queryKey={["stock-count-history-column", state.companyId, state.locationId, scope, encoded, field]}
      loadOptions={async (search, offset, signal) => {
        const params = new URLSearchParams({
          headerField: field,
          headerSearch: search,
          headerOffset: String(offset),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        });
        if (state.locationId) params.set("locationId", String(state.locationId));
        if (encoded) params.set("headerFilters", encoded);
        return getJson<ColumnFilterOptionsPage>(`/api/pos/retail/stock-counts/page?${params}`, signal);
      }}
    />
  );
}

export const sessionHistoryFields = [
  "session",
  "status",
  "location",
  "created",
  "lines",
  "counted",
  "variance",
] as const;
export const reportHistoryFields = [
  "session",
  "status",
  "location",
  "lines",
  "counted",
  "variance",
  "finalized",
] as const;
