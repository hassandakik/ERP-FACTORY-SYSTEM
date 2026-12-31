import { ColumnFilterMenu } from "@/components/ui/column-filter-menu";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { monthlySummaryCatalog, monthlySummaryText } from "@/i18n/catalog/monthly-summary";

const labels: Record<StockMovementMonthlyField, string> = {
  get month() {
    return monthlySummaryText("monthly-summary.month");
  },
  get openingQty() {
    return monthlySummaryText("monthly-summary.openingQty");
  },
  get openingRate() {
    return monthlySummaryText("monthly-summary.openingRate");
  },
  get openingValue() {
    return monthlySummaryText("monthly-summary.openingValue");
  },
  get inwardQty() {
    return monthlySummaryText("monthly-summary.stockInQty");
  },
  get inwardRate() {
    return monthlySummaryText("monthly-summary.stockInRate");
  },
  get inwardValue() {
    return monthlySummaryText("monthly-summary.stockInValue");
  },
  get outwardQty() {
    return monthlySummaryText("monthly-summary.stockOutQty");
  },
  get outwardRate() {
    return monthlySummaryText("monthly-summary.stockOutSellingPrice");
  },
  get outwardValue() {
    return monthlySummaryText("monthly-summary.stockOutSalesValue");
  },
  get closingQty() {
    return monthlySummaryText("monthly-summary.closingQty");
  },
  get closingRate() {
    return monthlySummaryText("monthly-summary.closingRate");
  },
  get closingValue() {
    return monthlySummaryText("monthly-summary.closingValue");
  },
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
  const { t } = useModuleTranslation(monthlySummaryCatalog);
  const headers = stockMovementMonthlyContract.parse(encoded || undefined) ?? stockMovementMonthlyContract.empty;
  const fields = hideMoney
    ? stockMovementMonthlyFields.filter((field) => field === "month" || field.endsWith("Qty"))
    : stockMovementMonthlyFields;
  const save = (next: typeof headers) => {
    if (!stockMovementMonthlyContract.fits(next)) return t("monthly-summary.tooManySelectedValues");
    setEncoded(stockMovementMonthlyContract.encode(next) ?? "");
  };
  return (
    <PhoneFilterRow role="toolbar" aria-label={t("monthly-summary.monthlyStockMovementColumn")}>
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
    </PhoneFilterRow>
  );
}
