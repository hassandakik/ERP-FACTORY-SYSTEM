import { ColumnFilterMenu } from "@/components/ui/column-filter-menu";
import { loadedColumnFacet, searchLoadedColumnFacet } from "@shared/loadedColumnHeaders";
import {
  stockMovementMonthlyContract,
  stockMovementMonthlyFields,
  stockMovementMonthlyKinds,
  stockMovementMonthlyValues,
  type StockMovementMonthlyField,
  type StockMovementMonthlyRow,
} from "@shared/stockMovementMonthlyHeaders";
import type { HeaderSelection } from "@shared/columnHeaderFilters";

const labels: Record<StockMovementMonthlyField, string> = {
  month: "Month",
  openingQty: "Opening Qty",
  openingRate: "Opening Rate",
  openingValue: "Opening Value",
  inwardQty: "Stock In Qty",
  inwardRate: "Stock In Rate",
  inwardValue: "Stock In Value",
  outwardQty: "Stock Out Qty",
  outwardRate: "Stock Out Selling Price",
  outwardValue: "Stock Out Sales Value",
  closingQty: "Closing Qty",
  closingRate: "Closing Rate",
  closingValue: "Closing Value",
};
export function StockMovementMonthlyFilters({
  rows,
  encoded,
  setEncoded,
  hideMoney = false,
  scope,
}: {
  rows: StockMovementMonthlyRow[];
  encoded: string;
  setEncoded: (value: string) => void;
  hideMoney?: boolean;
  scope: string;
}) {
  const headers = stockMovementMonthlyContract.parse(encoded || undefined) ?? stockMovementMonthlyContract.empty;
  const fields = hideMoney
    ? stockMovementMonthlyFields.filter((field) => field === "month" || field.endsWith("Qty"))
    : stockMovementMonthlyFields;
  const save = (next: typeof headers) => {
    if (!stockMovementMonthlyContract.fits(next)) return "Too many selected values.";
    setEncoded(stockMovementMonthlyContract.encode(next) ?? "");
  };
  return (
    <div className="flex flex-wrap gap-1" role="toolbar" aria-label="Monthly stock movement column controls">
      {fields.map((field) => {
        const apply = (selection?: HeaderSelection) => {
          const next = { ...headers, filters: { ...headers.filters }, conditions: { ...headers.conditions } };
          delete next.conditions?.[field];
          if (selection) next.filters[field] = selection;
          else delete next.filters[field];
          return save(next);
        };
        return (
          <ColumnFilterMenu
            key={field}
            label={labels[field]}
            testId={`${scope}-${field}`}
            selection={headers.filters[field]}
            condition={{
              kind: stockMovementMonthlyKinds[field],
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
            queryKey={[scope, encoded, field]}
            loadOptions={async (search, offset) =>
              searchLoadedColumnFacet(
                loadedColumnFacet(rows, headers, stockMovementMonthlyValues, field),
                search,
                offset
              )
            }
          />
        );
      })}
    </div>
  );
}
