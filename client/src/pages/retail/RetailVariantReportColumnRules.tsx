import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { ColumnFilterToolbar, FilteredNote } from "@/pages/stock-ledger/columnFilterParts";
import { RETAIL_VARIANT_REPORT_DEFAULT_LIMIT } from "@shared/retailVariantReportLimit";
import type { SalesRow, StockRow } from "./RetailVariantReportsParts";

const text = (value: string | null) => value || null;
const number = (value: number) => (Number.isFinite(value) ? String(value) : null);

function localDay(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const stockVariantColumns = defineLoadedTableColumns(
  ["brand", "style", "color", "size", "barcode", "sku", "quantity", "locations", "lastSale"] as const,
  {
    brand: "Brand", style: "Style", color: "Color", size: "Size", barcode: "Barcode", sku: "SKU",
    quantity: "Quantity", locations: "Locations", lastSale: "Last sale",
  },
  {
    brand: "text", style: "text", color: "text", size: "text", barcode: "text", sku: "text",
    quantity: "number", locations: "text", lastSale: "date",
  },
  {
    brand: (row: StockRow) => text(row.brand),
    style: (row: StockRow) => text(row.style),
    color: (row: StockRow) => text(row.color),
    size: (row: StockRow) => text(row.size),
    barcode: (row: StockRow) => text(row.barcode),
    sku: (row: StockRow) => text(row.sku),
    quantity: (row: StockRow) => number(row.quantity),
    locations: (row: StockRow) => text(row.locations),
    lastSale: (row: StockRow) => localDay(row.lastSaleAt),
  }
);

export const salesVariantColumns = defineLoadedTableColumns(
  ["brand", "style", "color", "size", "barcode", "sold", "returned", "net"] as const,
  {
    brand: "Brand", style: "Style", color: "Color", size: "Size", barcode: "Barcode",
    sold: "Sold", returned: "Returned", net: "Net",
  },
  {
    brand: "text", style: "text", color: "text", size: "text", barcode: "text",
    sold: "number", returned: "number", net: "number",
  },
  {
    brand: (row: SalesRow) => text(row.brand),
    style: (row: SalesRow) => text(row.style),
    color: (row: SalesRow) => text(row.color),
    size: (row: SalesRow) => text(row.size),
    barcode: (row: SalesRow) => text(row.barcode),
    sold: (row: SalesRow) => number(row.soldQuantity),
    returned: (row: SalesRow) => number(row.returnedQuantity),
    net: (row: SalesRow) => number(row.netQuantity),
  }
);

/** The SQL report LIMIT is applied before the response. Never offer facets from a possibly truncated result. */
export function useVariantReportColumnRules<Row, Field extends string>(
  rows: readonly Row[],
  columns: ReturnType<typeof defineLoadedTableColumns<Row, Field>>,
  scope: string,
  prefix: string
) {
  const phone = useErpPhoneLayout();
  const complete = rows.length < RETAIL_VARIANT_REPORT_DEFAULT_LIMIT;
  const rules = useLoadedTableColumnMenus(complete ? rows : [], columns, scope, prefix);
  return {
    rows: complete ? rules.filteredRows : rows,
    header: (field: Field) => (complete && !phone ? rules.render(field, "desktop") : columns.labels[field]),
    controls: !complete ? (
      <p className="mb-2 text-xs text-muted-foreground" data-testid={`${prefix}-capped`}>
        The report may be incomplete because it reached the 2,000-row limit. Narrow the report above to enable column filters.
      </p>
    ) : (
      <>
        {phone && (
          <ColumnFilterToolbar testId={`${prefix}-mobile-filters`} label="Column filters">
            {columns.fields.map((field) => (
              <span key={field}>{rules.render(field, "mobile")}</span>
            ))}
          </ColumnFilterToolbar>
        )}
        {rules.active && (
          <FilteredNote shown={rules.filteredRows.length} total={rows.length} clear={rules.clear} testId={`${prefix}-filtered`} />
        )}
      </>
    ),
  };
}
