import { ColumnFilterMenu } from "@/components/ui/column-filter-menu";
import { loadedColumnFacet, searchLoadedColumnFacet } from "@shared/loadedColumnHeaders";
import {
  stockMovementDrillContract,
  stockMovementDrillFields,
  stockMovementDrillKinds,
  stockMovementDrillValues,
  type StockMovementDrillField,
} from "@shared/stockMovementDrillHeaders";
import type { StockMovementDrillTx } from "./locationInventoryTypes";
import type { HeaderSelection } from "@shared/columnHeaderFilters";
const labels: Record<StockMovementDrillField, string> = {
  date: "Date",
  particulars: "Particulars",
  type: "Voucher Type",
  inwardQty: "Inward Qty",
  inwardRate: "Inward Rate",
  inwardValue: "Inward Value",
  outwardQty: "Outward Qty",
  outwardRate: "Outward Selling Price",
  outwardValue: "Outward Sales Value",
  closingQty: "Closing Qty",
  closingRate: "Closing Rate",
  closingValue: "Closing Value",
};
export function StockMovementDrillFilters({
  rows,
  encoded,
  setEncoded,
}: {
  rows: StockMovementDrillTx[];
  encoded: string;
  setEncoded: (s: string) => void;
}) {
  const h = stockMovementDrillContract.parse(encoded || undefined) ?? stockMovementDrillContract.empty;
  const save = (n: typeof h) => {
    if (!stockMovementDrillContract.fits(n)) return "Too many selected values.";
    setEncoded(stockMovementDrillContract.encode(n) ?? "");
  };
  return (
    <div className="flex flex-wrap gap-1" role="toolbar" aria-label="Stock movement transaction column controls">
      {stockMovementDrillFields.map((field) => {
        const apply = (selection?: HeaderSelection) => {
          const n = { ...h, filters: { ...h.filters }, conditions: { ...h.conditions } };
          delete n.conditions?.[field];
          if (selection) n.filters[field] = selection;
          else delete n.filters[field];
          return save(n);
        };
        return (
          <ColumnFilterMenu
            key={field}
            label={labels[field]}
            testId={`stock-movement-drill-${field}`}
            selection={h.filters[field]}
            condition={{
              kind: stockMovementDrillKinds[field],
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
            queryKey={["stock-movement-drill", encoded, field]}
            loadOptions={async (search, offset) =>
              searchLoadedColumnFacet(loadedColumnFacet(rows, h, stockMovementDrillValues, field), search, offset)
            }
          />
        );
      })}
    </div>
  );
}
