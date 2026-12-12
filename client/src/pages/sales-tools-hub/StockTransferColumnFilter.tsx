import { ColumnFilterMenu } from "@/components/ui/column-filter-menu";
import { loadedColumnFacet, searchLoadedColumnFacet } from "@shared/loadedColumnHeaders";
import {
  stockTransferContract,
  stockTransferKinds,
  stockTransferValues,
  type StockTransferField,
} from "@shared/stockTransferHeaders";
import type { HeaderSelection } from "@shared/columnHeaderFilters";
import type { useStockTransfersState } from "./useStockTransfersState";
type State = ReturnType<typeof useStockTransfersState>;
const labels: Record<StockTransferField, string> = {
  voucher: "Voucher",
  date: "Date",
  from: "From",
  to: "To",
  items: "Items",
  total: "Total",
  status: "Status",
  notes: "Notes",
};
export function StockTransferColumnFilter({ state, field }: { state: State; field: StockTransferField }) {
  const h = stockTransferContract.parse(state.headerFilters || undefined) ?? stockTransferContract.empty;
  const save = (n: typeof h) => {
    if (!stockTransferContract.fits(n)) return "Too many selected values.";
    state.setHeaderFilters(stockTransferContract.encode(n) ?? "");
  };
  const apply = (selection?: HeaderSelection) => {
    const n = { ...h, filters: { ...h.filters }, conditions: { ...h.conditions } };
    delete n.conditions?.[field];
    if (selection) n.filters[field] = selection;
    else delete n.filters[field];
    return save(n);
  };
  return (
    <ColumnFilterMenu
      label={labels[field]}
      testId={`stock-transfers-${field}`}
      selection={h.filters[field]}
      condition={{
        kind: stockTransferKinds[field],
        strictComparisons: true,
        current: h.conditions?.[field],
        save: (condition) => {
          const n = { ...h, filters: { ...h.filters }, conditions: { ...h.conditions, [field]: condition } };
          delete n.filters[field];
          return save(n);
        },
      }}
      sort={h.sort?.field === field ? h.sort.direction : undefined}
      onApply={apply}
      onSort={(direction) => save({ ...h, sort: direction ? { field, direction } : undefined })}
      queryKey={[
        "stock-transfers-column",
        state.selectedCompany?.id,
        state.period,
        state.search,
        state.headerFilters,
        field,
      ]}
      loadOptions={async (search, offset) =>
        searchLoadedColumnFacet(loadedColumnFacet(state.searchFiltered, h, stockTransferValues, field, stockTransferKinds), search, offset)
      }
    />
  );
}
