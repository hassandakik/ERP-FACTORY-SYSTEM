import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { Product, Sale } from "./useFactoryStockQueryWorkspaceState";
import { factoryStockText } from "@/i18n/catalog/factory-stock";

const text = (value: string | null | undefined) => (value && value.trim() ? value : null);
const num = (value: number) => (Number.isFinite(value) ? String(value) : null);
const day = (value: string | null | undefined) =>
  value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;

/*
 * /factory/stock-query workspace. /api/factory/stock-query-report returns the
 * Factory company's complete product list and every finalized sale for the
 * server-side period/location/customer/container filters, with no row limit.
 * Header rules run after the workspace toolbar (search, category, sort) and
 * only hide rows: KPI cards, the sales "Filtered total" footer and the CSV keep
 * the toolbar scope. Sales value, Price/bale and sale Totals have no separate
 * Factory price-role contract here, so they are not facets. Product names can
 * be replaced by MHD aliases on screen, so the product table filters on Code.
 */
export const workspaceProductColumns = defineLoadedTableColumns(
  ["code", "category", "bales", "kg", "sold"] as const,
  labelSet(
    {
      code: "factory-stock.code",
      category: "factory-stock.category",
      bales: "factory-stock.bales2",
      kg: "factory-stock.inHandKg",
      sold: "factory-stock.sold",
    },
    factoryStockText
  ),
  { code: "text", category: "text", bales: "number", kg: "number", sold: "number" },
  {
    code: (row: Product) => text(row.code),
    category: (row: Product) => text(row.categoryName),
    bales: (row: Product) => num(row.bales),
    kg: (row: Product) => num(row.kg),
    sold: (row: Product) => num(row.soldBales),
  }
);

export type NamedSale = Sale & { productName: string };
export const workspaceSaleColumns = defineLoadedTableColumns(
  ["date", "customer", "product", "qty"] as const,
  labelSet(
    {
      date: "factory-stock.date",
      customer: "factory-stock.customer",
      product: "factory-stock.product",
      qty: "factory-stock.qty",
    },
    factoryStockText
  ),
  { date: "date", customer: "text", product: "text", qty: "number" },
  {
    date: (row: NamedSale) => day(row.date),
    customer: (row: NamedSale) => text(row.customerName),
    product: (row: NamedSale) => text(row.productName) ?? "—",
    qty: (row: NamedSale) => num(row.qty),
  }
);

export const workspaceItemSaleColumns = defineLoadedTableColumns(
  ["date", "customer", "invoice", "qty"] as const,
  labelSet(
    {
      date: "factory-stock.date",
      customer: "factory-stock.customer",
      invoice: "factory-stock.invoice",
      qty: "factory-stock.qty",
    },
    factoryStockText
  ),
  { date: "date", customer: "text", invoice: "text", qty: "number" },
  {
    date: (row: Sale) => day(row.date),
    customer: (row: Sale) => text(row.customerName),
    invoice: (row: Sale) => text(row.invoiceNumber),
    qty: (row: Sale) => num(row.qty),
  }
);
