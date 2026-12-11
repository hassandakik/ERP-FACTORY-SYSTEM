import { createColumnHeaderContract } from "./columnHeaderFilters";
export const stockMovementDrillFields = [
  "date",
  "particulars",
  "type",
  "inwardQty",
  "inwardRate",
  "inwardValue",
  "outwardQty",
  "outwardRate",
  "outwardValue",
  "closingQty",
  "closingRate",
  "closingValue",
] as const;
export type StockMovementDrillField = (typeof stockMovementDrillFields)[number];
export const stockMovementDrillKinds = Object.fromEntries(
  stockMovementDrillFields.map((f) => [
    f,
    f === "date" ? "date" : f === "particulars" || f === "type" ? "text" : "number",
  ])
) as Record<StockMovementDrillField, "date" | "text" | "number">;
export const stockMovementDrillContract = createColumnHeaderContract(stockMovementDrillFields, stockMovementDrillKinds);
type Row = {
  date?: unknown;
  particulars?: unknown;
  vchType?: unknown;
  inwardQty?: unknown;
  inwardRate?: unknown;
  inwardValue?: unknown;
  outwardQty?: unknown;
  outwardRate?: unknown;
  outwardValue?: unknown;
  saleValue?: unknown;
  closingQty?: unknown;
  closingRate?: unknown;
  closingValue?: unknown;
};
const n = (v: unknown) => String(Number(v ?? 0));
export const stockMovementDrillValues: Record<StockMovementDrillField, (row: Row) => string | null> = {
  date: (r) => (r.date ? String(r.date).slice(0, 10) : null),
  particulars: (r) => String(r.particulars ?? ""),
  type: (r) => String(r.vchType ?? ""),
  inwardQty: (r) => n(r.inwardQty),
  inwardRate: (r) => n(r.inwardRate),
  inwardValue: (r) => n(r.inwardValue),
  outwardQty: (r) => n(r.outwardQty),
  outwardRate: (r) => n(r.saleValue === 0 ? 0 : r.outwardRate),
  outwardValue: (r) => n(r.saleValue === 0 ? 0 : r.outwardValue),
  closingQty: (r) => n(r.closingQty),
  closingRate: (r) => n(r.closingRate),
  closingValue: (r) => n(r.closingValue),
};
