import { ColumnFilterMenu, type ColumnFilterOptionsPage } from "@/components/ui/column-filter-menu";
import { getJson } from "./retailInventoryTypes";
import {
  retailSalesHistoryHeaderContract,
  retailSalesHistoryHeaderKinds,
  type RetailSalesHistoryHeaderField,
} from "@shared/retailSalesHistoryHeaderFilters";
import type { HeaderSelection } from "@shared/columnHeaderFilters";
import type { useRetailSalesHistoryState } from "./useRetailSalesHistoryState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";

type State = ReturnType<typeof useRetailSalesHistoryState>;
const labels: Record<RetailSalesHistoryHeaderField, string> = {
  get receipt() {
    return retailText("retail.receipt3");
  },
  get date() {
    return retailText("retail.date");
  },
  get customer() {
    return retailText("retail.customer");
  },
  get status() {
    return retailText("retail.status");
  },
};

export function RetailSalesHistoryColumnFilter({
  state,
  field,
}: {
  state: State;
  field: RetailSalesHistoryHeaderField;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  const headers =
    retailSalesHistoryHeaderContract.parse(state.headerFilters || undefined) ?? retailSalesHistoryHeaderContract.empty;
  function save(next: typeof headers) {
    if (!retailSalesHistoryHeaderContract.fits(next)) return t("retail.tooManySelectedValues");
    state.setHeaderFilters(retailSalesHistoryHeaderContract.encode(next) ?? "");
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
      testId={`retail-history-column-${field}`}
      selection={headers.filters[field]}
      condition={{
        kind: retailSalesHistoryHeaderKinds[field],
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
      queryKey={[
        "retail-history-column",
        state.companyKey,
        state.submittedFilters,
        state.customer?.id,
        state.headerFilters,
        field,
      ]}
      loadOptions={async (search, offset, signal) => {
        const params = new URLSearchParams();
        const source = {
          receipt: state.submittedFilters?.receipt,
          search: state.submittedFilters?.search,
          barcode: state.submittedFilters?.barcode,
          dateFrom: state.submittedFilters?.dateFrom,
          dateTo: state.submittedFilters?.dateTo,
          locationId: state.submittedFilters?.locationId,
          customerId: state.customer?.id,
        };
        for (const [key, value] of Object.entries(source))
          if (value !== undefined && value !== "") params.set(key, String(value));
        params.set("headerField", field);
        params.set("timeZone", Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
        params.set("headerSearch", search);
        params.set("headerOffset", String(offset));
        if (state.headerFilters) params.set("headerFilters", state.headerFilters);
        return getJson<ColumnFilterOptionsPage>(`/api/pos/retail/sales/search-page?${params}`, signal);
      }}
    />
  );
}
