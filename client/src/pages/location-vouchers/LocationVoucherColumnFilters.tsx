import { ColumnFilterMenu } from "@/components/ui/column-filter-menu";
import type { HeaderSelection } from "@shared/columnHeaderFilters";
import { loadedColumnFacet, searchLoadedColumnFacet } from "@shared/loadedColumnHeaders";
import {
  locationVoucherContract,
  locationVoucherFields,
  locationVoucherKinds,
  locationVoucherValues,
  type LocationVoucherField,
} from "@shared/locationVoucherHeaders";
import type { Transaction } from "./LocationVouchersTypes";

const labels: Record<LocationVoucherField, string> = {
  date: "Date",
  particulars: "Particulars",
  type: "Vch Type",
  inwardQty: "Inward Qty",
  inwardRate: "Inward Rate",
  inwardValue: "Inward Value",
  outwardQty: "Outward Qty",
  outwardRate: "Outward Rate",
  outwardValue: "Outward Value",
  closingQty: "Closing Qty",
  closingRate: "Closing Rate",
  closingValue: "Closing Value",
};

export function LocationVoucherColumnFilters({
  rows,
  encoded,
  setEncoded,
  hideMoney,
}: {
  rows: Transaction[];
  encoded: string;
  setEncoded: (value: string) => void;
  hideMoney: boolean;
}) {
  const headers = locationVoucherContract.parse(encoded || undefined) ?? locationVoucherContract.empty;
  const fields = hideMoney
    ? locationVoucherFields.filter(
        (field) => field === "date" || field === "particulars" || field === "type" || field.endsWith("Qty")
      )
    : locationVoucherFields;
  const save = (next: typeof headers) => {
    if (!locationVoucherContract.fits(next)) return "Too many selected values.";
    setEncoded(locationVoucherContract.encode(next) ?? "");
  };

  return (
    <div
      className="flex flex-wrap gap-1 rounded-lg border bg-card p-2"
      role="toolbar"
      aria-label="Location voucher column controls"
    >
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
            testId={`location-vouchers-${field}`}
            selection={headers.filters[field]}
            condition={{
              kind: locationVoucherKinds[field],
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
            queryKey={["location-vouchers-column", encoded, field]}
            loadOptions={async (search, offset) =>
              searchLoadedColumnFacet(loadedColumnFacet(rows, headers, locationVoucherValues, field), search, offset)
            }
          />
        );
      })}
    </div>
  );
}
