import { format, isValid } from "date-fns";
import type { ColumnValues } from "@shared/loadedColumnHeaders";
import type { HeaderKind } from "@shared/columnHeaderConditions";
import type { Voucher } from "./types";

export const posDaybookFields = ["time", "receipt", "kind", "location", "notes"] as const;
type Field = (typeof posDaybookFields)[number];
export const posDaybookLabels: Record<Field, string> = {
  time: "Time",
  receipt: "Receipt #",
  kind: "Type",
  location: "Location",
  notes: "Notes",
};
export const posDaybookKinds: Record<Field, HeaderKind> = {
  time: "text",
  receipt: "text",
  kind: "text",
  location: "text",
  notes: "text",
};

export function posDaybookType(voucher: Voucher) {
  return voucher.voucherType === "Sales" ? "Sale" : "Transfer";
}

export function posDaybookLocation(voucher: Voucher) {
  return voucher.locationName || `Location ${voucher.locationId}`;
}

/** The same local 24-hour minute is used by the cell, the options and the sort. */
export function posDaybookTime(voucher: Voucher): string | null {
  const time = voucher.createdAt ? new Date(voucher.createdAt) : null;
  return time && isValid(time) ? format(time, "yyyy-MM-dd HH:mm") : null;
}

export function posDaybookNotes(voucher: Voucher): string | null {
  return voucher.description?.replace(/\s+/g, " ").trim() || null;
}

export const posDaybookValues: ColumnValues<Voucher, Field> = {
  time: posDaybookTime,
  receipt: (v) => v.voucherNumber || null,
  kind: posDaybookType,
  location: posDaybookLocation,
  notes: posDaybookNotes,
};

/** POS reads the existing unpaginated, server-authorized date window. */
export function readCompletePosDaybook(body: unknown): Voucher[] {
  if (!Array.isArray(body)) throw new Error("The server did not return the complete POS daybook period.");
  return body;
}
