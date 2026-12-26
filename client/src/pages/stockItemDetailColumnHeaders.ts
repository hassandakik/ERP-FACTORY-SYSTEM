import { parseHeaderOperand } from "@shared/columnHeaderConditions";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { InventoryLocation, Sale, StockItemDetails } from "./useStockItemDetailStateTypes";
import { stockItemsText } from "@/i18n/catalog/stock-items";

type Purchase = StockItemDetails["purchases"][number];

/** Exact numeric text for filtering and sorting; never a formatted amount. */
function exactNumber(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = parseHeaderOperand("number", value);
  return parsed === null ? null : String(parsed);
}

/** Calendar day only. The sale date is a voucher DATE, so keep its literal day. */
function calendarDay(value: string | null | undefined): string | null {
  const day = value?.slice(0, 10) ?? "";
  return parseHeaderOperand("date", day) === null ? null : day;
}

const text = (value: string | null | undefined) => (value && value.trim() ? value : null);

/*
 * Stock Query detail tables. The /api/stock-items/:id/details response is the
 * complete company-owned result for the chosen period (no paging), so header
 * rules run on loaded rows after the period and location toolbar.
 *
 * Purchase Rate/Amount and location Avg Rate/Total Value are cost fields. The
 * endpoint has no separate cost-role contract yet, so they are deliberately not
 * filterable: no cost value reaches a picker until that contract exists.
 */
export const purchaseColumns = defineLoadedTableColumns(
  ["container", "quantity"] as const,
  {
    get container() {
      return stockItemsText("stock-items.container");
    },
    get quantity() {
      return stockItemsText("stock-items.qty2");
    },
  },
  { container: "text", quantity: "number" },
  {
    container: (row: Purchase) => text(row.containerNumber) ?? text(row.supplierName),
    quantity: (row: Purchase) => exactNumber(row.quantity),
  }
);

export const saleColumns = defineLoadedTableColumns(
  ["date", "location", "quantity", "rate"] as const,
  {
    get date() {
      return stockItemsText("stock-items.date");
    },
    get location() {
      return stockItemsText("stock-items.location2");
    },
    get quantity() {
      return stockItemsText("stock-items.qty2");
    },
    get rate() {
      return stockItemsText("stock-items.rate");
    },
  },
  { date: "date", location: "text", quantity: "number", rate: "number" },
  {
    date: (row: Sale) => calendarDay(row.saleDate),
    location: (row: Sale) => text(row.locationName),
    quantity: (row: Sale) => exactNumber(row.quantity),
    rate: (row: Sale) => exactNumber(row.sellingPrice),
  }
);

export const locationColumns = defineLoadedTableColumns(
  ["location", "quantity"] as const,
  {
    get location() {
      return stockItemsText("stock-items.location2");
    },
    get quantity() {
      return stockItemsText("stock-items.quantity");
    },
  },
  { location: "text", quantity: "number" },
  {
    location: (row: InventoryLocation) => text(row.locationName),
    quantity: (row: InventoryLocation) => exactNumber(row.quantity),
  }
);
