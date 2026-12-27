/**
 * Shared data for the Stock Transfer Order screen tests: three locations, two
 * stock groups and the per-location quantities the inventory matrix shows.
 */
import type {
  ExistingStockTransfer,
  Location,
  LocationSummaryResponse,
  OrderItem,
  StockItemOption,
  StockTransferRevision,
} from "@/pages/stock-transfer-order/types";

export const YARD: Location = { id: 1, name: "Yard", code: "YRD" };
export const WAREHOUSE: Location = { id: 2, name: "Warehouse", code: "WH" };
export const SHOP: Location = { id: 3, name: "Shop", code: "SHP" };
export const LOCATIONS: Location[] = [YARD, WAREHOUSE, SHOP];

export const SHIRTS: StockItemOption = { id: 11, name: "Shirts", code: "SH-1", uom: "bale" };
export const JEANS: StockItemOption = { id: 12, name: "Jeans", code: "JN-1", uom: "bale" };
export const SHOES: StockItemOption = { id: 21, name: "Shoes", code: "SO-1", uom: "bale" };
export const STOCK_ITEMS: StockItemOption[] = [SHIRTS, JEANS, SHOES];

const at = (quantity: number, rate = 10) => ({ quantity, rate, value: quantity * rate });

/** Clothing: Shirts 40 @ Yard / 5 @ Warehouse, Jeans 12 @ Yard / none @ Warehouse. Footwear: Shoes 7 @ Warehouse. */
export const SUMMARY: LocationSummaryResponse = {
  asOfDate: "2026-12-01",
  grandTotals: { 1: at(52), 2: at(12) },
  stockGroups: [
    {
      id: 100,
      code: "CL",
      name: "Clothing",
      locationData: { 1: at(52), 2: at(5) },
      items: [
        {
          id: SHIRTS.id,
          code: SHIRTS.code,
          name: SHIRTS.name,
          uom: "bale",
          locationData: { 1: at(40, 25), 2: at(5, 26) },
        },
        { id: JEANS.id, code: JEANS.code, name: JEANS.name, uom: "bale", locationData: { 1: at(12, 30) } },
      ],
    },
    {
      id: 200,
      code: "FW",
      name: "Footwear",
      locationData: { 2: at(7) },
      items: [{ id: SHOES.id, code: SHOES.code, name: SHOES.name, uom: "bale", locationData: { 2: at(7, 50) } }],
    },
  ],
};

export function orderItem(overrides: Partial<OrderItem> = {}): OrderItem {
  return {
    stockItemId: SHIRTS.id,
    stockItemName: SHIRTS.name,
    stockItemCode: SHIRTS.code,
    uom: "bale",
    sourceLocationId: YARD.id,
    sourceLocationName: YARD.name,
    quantity: 4,
    availableQty: 40,
    rate: 25,
    ...overrides,
  };
}

export const EDIT_VOUCHER_ID = 501;
export const TRANSFER_ID = 77;

export const EXISTING_TRANSFER: ExistingStockTransfer = {
  id: TRANSFER_ID,
  destinationLocationId: SHOP.id,
  notes: "Weekly shop refill",
  items: [
    { stockItemId: SHIRTS.id, sourceLocationId: YARD.id, quantity: "10", rate: "25" },
    { stockItemId: SHOES.id, sourceLocationId: WAREHOUSE.id, quantity: "3", rate: "50" },
  ],
};

export const REVISIONS: StockTransferRevision[] = [
  {
    id: 901,
    revisionNumber: 1,
    optional: false,
    revisionDate: "2026-11-20T10:00:00Z",
    note: "Shop sold 2 bales",
    items: [
      { stockItemName: "Shirts", sourceLocationName: "Yard", originalQuantity: "12", delta: "-2", newQuantity: "10" },
      { stockItemName: "Shoes", sourceLocationName: null, originalQuantity: "0", delta: "3", newQuantity: "3" },
    ],
  },
];
