import { createColumnHeaderContract, MAX_COLUMN_HEADER_QUERY } from "./columnHeaderFilters";
import type { ColumnHeaderFilters } from "./columnHeaderFilters";

export type { HeaderSelection, HeaderValue } from "./columnHeaderFilters";

export const stockItemHeaderFields = ["name", "group", "grade", "category", "aliases", "status"] as const;
export type StockItemHeaderField = (typeof stockItemHeaderFields)[number];
export type StockItemHeaders = ColumnHeaderFilters<StockItemHeaderField>;

const contract = createColumnHeaderContract(stockItemHeaderFields, { name: "text" });
export const emptyStockItemHeaders = contract.empty;
export const MAX_STOCK_ITEM_HEADER_QUERY = MAX_COLUMN_HEADER_QUERY;
export const isStockItemHeaderField = contract.isField;
export const encodeStockItemHeaders = contract.encode;
export const stockItemHeadersFit = contract.fits;
export const parseStockItemHeaders = contract.parse;
