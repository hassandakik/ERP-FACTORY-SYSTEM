import { createColumnHeaderContract } from "./columnHeaderFilters";

export const locationVoucherFields = [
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

export type LocationVoucherField = (typeof locationVoucherFields)[number];

export const locationVoucherKinds = Object.fromEntries(
  locationVoucherFields.map((field) => [
    field,
    field === "date" ? "date" : field === "particulars" || field === "type" ? "text" : "number",
  ])
) as Record<LocationVoucherField, "date" | "text" | "number">;

export const locationVoucherContract = createColumnHeaderContract(locationVoucherFields, locationVoucherKinds);

type Row = {
  date: string;
  particulars: string;
  vchType: string;
  inwardQty: number;
  inwardRate: number;
  inwardValue: number;
  outwardQty: number;
  outwardRate: number;
  outwardValue: number;
  closingQty: number;
  closingRate: number;
  closingValue: number;
  isPOS?: boolean;
  posSellingRate?: number;
  posSellingValue?: number;
};

const number = (value: number | null | undefined) => String(value ?? 0);
const displayedOutwardRate = (row: Row) => (row.isPOS && row.posSellingRate ? row.posSellingRate : row.outwardRate);
const displayedOutwardValue = (row: Row) => (row.isPOS && row.posSellingValue ? row.posSellingValue : row.outwardValue);

export const locationVoucherValues: Record<LocationVoucherField, (row: Row) => string | null> = {
  date: (row) => row.date?.slice(0, 10) || null,
  particulars: (row) => row.particulars || null,
  type: (row) => row.vchType || null,
  inwardQty: (row) => number(row.inwardQty),
  inwardRate: (row) => number(row.inwardRate),
  inwardValue: (row) => number(row.inwardValue),
  outwardQty: (row) => number(row.outwardQty),
  outwardRate: (row) => number(displayedOutwardRate(row)),
  outwardValue: (row) => number(displayedOutwardValue(row)),
  closingQty: (row) => number(row.closingQty),
  closingRate: (row) => number(row.closingRate),
  closingValue: (row) => number(row.closingValue),
};
