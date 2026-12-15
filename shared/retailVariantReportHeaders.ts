import { createColumnHeaderContract } from "./columnHeaderFilters";
import type { HeaderKind } from "./columnHeaderConditions";

/**
 * Retail Stock by Variant / Sales by Variant header rules. They are evaluated
 * by the report SQL before its row cap. Cost, value, revenue and profit are
 * money and never filter fields.
 */
export const retailStockReportFields = [
  "brand",
  "style",
  "color",
  "size",
  "barcode",
  "sku",
  "quantity",
  "locations",
  "lastSale",
] as const;
export type RetailStockReportField = (typeof retailStockReportFields)[number];
export const retailStockReportLabels: Record<RetailStockReportField, string> = {
  brand: "Brand",
  style: "Style",
  color: "Color",
  size: "Size",
  barcode: "Barcode",
  sku: "SKU",
  quantity: "Quantity",
  locations: "Locations",
  lastSale: "Last sale",
};
export const retailStockReportKinds: Record<RetailStockReportField, HeaderKind> = {
  brand: "text",
  style: "text",
  color: "text",
  size: "text",
  barcode: "text",
  sku: "text",
  quantity: "number",
  locations: "text",
  lastSale: "date",
};
export const retailStockReportContract = createColumnHeaderContract(
  retailStockReportFields,
  retailStockReportKinds,
  true
);

export const retailSalesReportFields = [
  "brand",
  "style",
  "color",
  "size",
  "barcode",
  "sold",
  "returned",
  "net",
] as const;
export type RetailSalesReportField = (typeof retailSalesReportFields)[number];
export const retailSalesReportLabels: Record<RetailSalesReportField, string> = {
  brand: "Brand",
  style: "Style",
  color: "Color",
  size: "Size",
  barcode: "Barcode",
  sold: "Sold",
  returned: "Returned",
  net: "Net",
};
export const retailSalesReportKinds: Record<RetailSalesReportField, HeaderKind> = {
  brand: "text",
  style: "text",
  color: "text",
  size: "text",
  barcode: "text",
  sold: "number",
  returned: "number",
  net: "number",
};
export const retailSalesReportContract = createColumnHeaderContract(
  retailSalesReportFields,
  retailSalesReportKinds,
  true
);
