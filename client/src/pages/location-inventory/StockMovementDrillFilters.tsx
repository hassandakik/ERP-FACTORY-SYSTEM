import { ColumnFilterMenu } from "@/components/ui/column-filter-menu";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog, locationInventoryText } from "@/i18n/catalog/location-inventory";
const labels: Record<StockMovementDrillField, string> = {
  get date() {
    return locationInventoryText("location-inventory.date");
  },
  get particulars() {
    return locationInventoryText("location-inventory.particulars");
  },
  get type() {
    return locationInventoryText("location-inventory.voucherType");
  },
  get inwardQty() {
    return locationInventoryText("location-inventory.inwardQty");
  },
  get inwardRate() {
    return locationInventoryText("location-inventory.inwardRate");
  },
  get inwardValue() {
    return locationInventoryText("location-inventory.inwardValue");
  },
  get outwardQty() {
    return locationInventoryText("location-inventory.outwardQty");
  },
  get outwardRate() {
    return locationInventoryText("location-inventory.outwardSellingPrice");
  },
  get outwardValue() {
    return locationInventoryText("location-inventory.outwardSalesValue");
  },
  get closingQty() {
    return locationInventoryText("location-inventory.closingQty");
  },
  get closingRate() {
    return locationInventoryText("location-inventory.closingRate");
  },
  get closingValue() {
    return locationInventoryText("location-inventory.closingValue");
  },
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
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const h = stockMovementDrillContract.parse(encoded || undefined) ?? stockMovementDrillContract.empty;
  const save = (n: typeof h) => {
    if (!stockMovementDrillContract.fits(n)) return t("location-inventory.tooManySelectedValues");
    setEncoded(stockMovementDrillContract.encode(n) ?? "");
  };
  return (
    <PhoneFilterRow role="toolbar" aria-label={t("location-inventory.stockMovementTransactionColumn")}>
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
    </PhoneFilterRow>
  );
}
