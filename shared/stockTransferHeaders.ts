import { createColumnHeaderContract } from "./columnHeaderFilters";
export const stockTransferFields = ["voucher", "date", "from", "to", "items", "total", "status", "notes"] as const;
export type StockTransferField = (typeof stockTransferFields)[number];
export const stockTransferKinds = {
  voucher: "text",
  date: "date",
  from: "text",
  to: "text",
  items: "text",
  total: "number",
  status: "text",
  notes: "text",
} as const;
export const stockTransferContract = createColumnHeaderContract(stockTransferFields, stockTransferKinds, true);
type Row = {
  voucherNumber: string;
  voucherDate: string;
  sourceLocationName: string;
  destinationLocationName: string;
  stockItemNames: string[];
  totalAmount: number;
  inventoryApplied: boolean | null;
  notes: string | null;
};
export const stockTransferValues: Record<StockTransferField, (row: Row) => string | null> = {
  voucher: (r) => r.voucherNumber,
  date: (r) => r.voucherDate?.slice(0, 10) || null,
  from: (r) => r.sourceLocationName,
  to: (r) => r.destinationLocationName,
  items: (r) => r.stockItemNames.join(", ") || null,
  total: (r) => String(r.totalAmount),
  status: (r) => (r.inventoryApplied ? "Applied" : "Pending"),
  notes: (r) => r.notes?.trim() || null,
};
