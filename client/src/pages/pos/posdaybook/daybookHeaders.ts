import type { ColumnValues } from "@shared/loadedColumnHeaders";
import type { HeaderKind } from "@shared/columnHeaderConditions";
import type { Voucher } from "./types";

export const posDaybookFields = ["receipt", "kind", "location"] as const;
type Field = (typeof posDaybookFields)[number];
export const posDaybookLabels: Record<Field, string> = { receipt: "Receipt #", kind: "Type", location: "Location" };
export const posDaybookKinds: Record<Field, HeaderKind> = { receipt: "text", kind: "text", location: "text" };

export function posDaybookType(voucher: Voucher) {
  return voucher.voucherType === "Sales" ? "Sale" : "Transfer";
}

export function posDaybookLocation(voucher: Voucher) {
  return voucher.locationName || `Location ${voucher.locationId}`;
}

export const posDaybookValues: ColumnValues<Voucher, Field> = {
  receipt: (v) => v.voucherNumber || null,
  kind: posDaybookType,
  location: posDaybookLocation,
};

/** POS reads the existing unpaginated, server-authorized date window. */
export function readCompletePosDaybook(body: unknown): Voucher[] {
  if (!Array.isArray(body)) throw new Error("The server did not return the complete POS daybook period.");
  return body;
}
