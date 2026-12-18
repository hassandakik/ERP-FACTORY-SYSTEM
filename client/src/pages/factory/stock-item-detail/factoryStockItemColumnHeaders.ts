import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import type { BaleProductDetail, LoadedEntry, PressedEntry, SaleEntry } from "./FactoryStockItemCurrentStockCard";

type StockLocation = BaleProductDetail["currentStock"]["locations"][number];

const text = (value: string | null | undefined) => (value && value.trim() ? value : null);
const num = (value: number) => (Number.isFinite(value) ? String(value) : null);
const day = (value: string | null | undefined) =>
  value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;

/*
 * /factory/stock-query/:id reads /api/factory/bale-product-detail/:productId,
 * which is authorized by Factory Stock Query (or the Bales hub Products tab),
 * scoped to the Factory company and returns every bale and order line for the
 * product with no limit. Rules run on loaded rows. Price/Bale and sale/loaded
 * Totals have no separate Factory price-role contract on this endpoint, so they
 * are not facets; table footers keep every row.
 */
export const factoryLocationColumns = defineLoadedTableColumns(
  ["location", "bales", "weight"] as const,
  { location: "Location", bales: "Bales", weight: "Weight (kg)" },
  { location: "text", bales: "number", weight: "number" },
  {
    location: (row: StockLocation) => text(row.locationName),
    bales: (row: StockLocation) => num(row.qty),
    weight: (row: StockLocation) => num(row.totalWeight),
  }
);
export const factoryPressedColumns = defineLoadedTableColumns(
  ["date", "qty", "weight"] as const,
  { date: "Date", qty: "Qty", weight: "Weight (kg)" },
  { date: "date", qty: "number", weight: "number" },
  {
    date: (row: PressedEntry) => day(row.date),
    qty: (row: PressedEntry) => num(row.qty),
    weight: (row: PressedEntry) => num(row.totalWeight),
  }
);
export const factorySaleColumns = defineLoadedTableColumns(
  ["date", "customer", "invoice", "qty"] as const,
  { date: "Date", customer: "Customer", invoice: "Invoice", qty: "Qty" },
  { date: "date", customer: "text", invoice: "text", qty: "number" },
  {
    date: (row: SaleEntry) => day(row.orderDate),
    customer: (row: SaleEntry) => text(row.customerName),
    invoice: (row: SaleEntry) => text(row.invoiceNumber),
    qty: (row: SaleEntry) => num(row.qty),
  }
);
export const factoryLoadedColumns = defineLoadedTableColumns(
  ["invoice", "customer", "container", "qty"] as const,
  { invoice: "Invoice", customer: "Customer", container: "Container", qty: "Qty" },
  { invoice: "text", customer: "text", container: "text", qty: "number" },
  {
    invoice: (row: LoadedEntry) => text(row.invoiceNumber),
    customer: (row: LoadedEntry) => text(row.customerName),
    container: (row: LoadedEntry) => text(row.containerNumber) ?? "—",
    qty: (row: LoadedEntry) => num(row.qty),
  }
);

/** Header rules for one detail table, keyed by Factory company and product. */
export function useFactoryDetailRules<Row, Field extends string>(
  rows: readonly Row[],
  columns: ReturnType<typeof defineLoadedTableColumns<Row, Field>>,
  productId: number,
  name: string
) {
  const { selectedCompany } = useCompany();
  return useToolbarColumnRules(
    rows,
    columns,
    [selectedCompany?.id ?? "none", productId].join("|"),
    `factory-stock-${name}`,
    `${name} column filters`
  );
}
