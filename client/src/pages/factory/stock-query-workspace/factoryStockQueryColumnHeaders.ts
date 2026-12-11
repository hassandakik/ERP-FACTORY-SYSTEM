import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { LocationSummary, Product, Sale } from "./useFactoryStockQueryWorkspaceState";

const text = (value: string | null | undefined) => (value && value.trim() ? value : null);
const num = (value: number) => (Number.isFinite(value) ? String(value) : null);
const day = (value: string | null | undefined) => (/^\d{4}-\d{2}-\d{2}/.test(value ?? "") ? value!.slice(0, 10) : null);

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
  { code: "Code", category: "Category", bales: "Bales", kg: "In hand (kg)", sold: "Sold" },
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
  { date: "Date", customer: "Customer", product: "Product", qty: "Qty" },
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
  { date: "Date", customer: "Customer", invoice: "Invoice", qty: "Qty" },
  { date: "date", customer: "text", invoice: "text", qty: "number" },
  {
    date: (row: Sale) => day(row.date),
    customer: (row: Sale) => text(row.customerName),
    invoice: (row: Sale) => text(row.invoiceNumber),
    qty: (row: Sale) => num(row.qty),
  }
);

export const workspaceLocationColumns = defineLoadedTableColumns(
  ["location", "bales", "kg"] as const,
  { location: "Location", bales: "Bales", kg: "KG" },
  { location: "text", bales: "number", kg: "number" },
  {
    location: (row: LocationSummary) => text(row.name),
    bales: (row: LocationSummary) => num(row.bales),
    kg: (row: LocationSummary) => num(row.kg),
  }
);
