import { ColumnFilterMenu } from "@/components/ui/column-filter-menu";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { voucherListsCatalog, voucherListsText } from "@/i18n/catalog/voucher-lists";

const labels: Record<LocationVoucherField, string> = {
  get date() {
    return voucherListsText("voucher-lists.date");
  },
  get particulars() {
    return voucherListsText("voucher-lists.particulars");
  },
  get type() {
    return voucherListsText("voucher-lists.vchType");
  },
  get inwardQty() {
    return voucherListsText("voucher-lists.inwardQty");
  },
  get inwardRate() {
    return voucherListsText("voucher-lists.inwardRate");
  },
  get inwardValue() {
    return voucherListsText("voucher-lists.inwardValue");
  },
  get outwardQty() {
    return voucherListsText("voucher-lists.outwardQty");
  },
  get outwardRate() {
    return voucherListsText("voucher-lists.outwardRate");
  },
  get outwardValue() {
    return voucherListsText("voucher-lists.outwardValue");
  },
  get closingQty() {
    return voucherListsText("voucher-lists.closingQty");
  },
  get closingRate() {
    return voucherListsText("voucher-lists.closingRate");
  },
  get closingValue() {
    return voucherListsText("voucher-lists.closingValue");
  },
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
  const { t } = useModuleTranslation(voucherListsCatalog);
  const headers = locationVoucherContract.parse(encoded || undefined) ?? locationVoucherContract.empty;
  const fields = hideMoney
    ? locationVoucherFields.filter(
        (field) => field === "date" || field === "particulars" || field === "type" || field.endsWith("Qty")
      )
    : locationVoucherFields;
  const save = (next: typeof headers) => {
    if (!locationVoucherContract.fits(next)) return t("voucher-lists.tooManySelectedValues");
    setEncoded(locationVoucherContract.encode(next) ?? "");
  };

  return (
    <PhoneFilterRow
      className="rounded-lg border bg-card p-2"
      role="toolbar"
      aria-label={t("voucher-lists.locationVoucherColumnControls")}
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
    </PhoneFilterRow>
  );
}
