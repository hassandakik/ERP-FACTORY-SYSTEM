import { createColumnHeaderContract } from "./columnHeaderFilters";

export const stockMovementMonthlyFields = [
  "month",
  "openingQty",
  "openingRate",
  "openingValue",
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
export type StockMovementMonthlyField = (typeof stockMovementMonthlyFields)[number];
export const stockMovementMonthlyKinds = Object.fromEntries(
  stockMovementMonthlyFields.map((field) => [field, field === "month" ? "text" : "number"])
) as Record<StockMovementMonthlyField, "text" | "number">;
export const stockMovementMonthlyContract = createColumnHeaderContract(
  stockMovementMonthlyFields,
  stockMovementMonthlyKinds
);

export type StockMovementMonthlyRow = {
  monthName?: string;
  openingQty?: unknown;
  openingRate?: unknown;
  openingValue?: unknown;
  inwardQty?: unknown;
  inwardRate?: unknown;
  inwardValue?: unknown;
  outwardQty?: number;
  outwardRate?: unknown;
  outwardValue?: number;
  soldQty?: number;
  soldValue?: number;
  closingQty?: unknown;
  closingRate?: unknown;
  closingValue?: unknown;
};
const n = (value: unknown) => String(Number(value ?? 0));
export const stockMovementMonthlyValues: Record<
  StockMovementMonthlyField,
  (row: StockMovementMonthlyRow) => string | null
> = {
  month: (row) => row.monthName ?? null,
  openingQty: (row) => n(row.openingQty),
  openingRate: (row) => n(row.openingRate),
  openingValue: (row) => n(row.openingValue),
  inwardQty: (row) => n(row.inwardQty),
  inwardRate: (row) => n(row.inwardRate),
  inwardValue: (row) => n(row.inwardValue),
  outwardQty: (row) => n(row.soldQty ?? row.outwardQty),
  outwardRate: (row) => {
    const qty = Number(row.soldQty ?? row.outwardQty ?? 0);
    return String(qty ? Number(row.soldValue ?? row.outwardValue ?? 0) / qty : 0);
  },
  outwardValue: (row) => n(row.soldValue ?? row.outwardValue),
  closingQty: (row) => n(row.closingQty),
  closingRate: (row) => n(row.closingRate),
  closingValue: (row) => n(row.closingValue),
};
