import { format, isValid } from "date-fns";
import type { ColumnValues } from "@shared/loadedColumnHeaders";
import type { HeaderKind } from "@shared/columnHeaderConditions";
import type { Voucher } from "./types";
import { postedPosZmwAmount } from "./zmwDisplay";
import { posText } from "@/i18n/catalog/pos";

export const posDaybookFields = ["time", "receipt", "kind", "location", "amountUsd", "amountZmw", "notes"] as const;
type Field = (typeof posDaybookFields)[number];
export const posDaybookLabels: Record<Field, string> = {
  get time() {
    return posText("pos.time");
  },
  get receipt() {
    return posText("pos.receipt");
  },
  get kind() {
    return posText("pos.type");
  },
  get location() {
    return posText("pos.location2");
  },
  get amountUsd() {
    return posText("pos.postedAmountUsd");
  },
  get amountZmw() {
    return posText("pos.postedAmountZmw");
  },
  get notes() {
    return posText("pos.notes");
  },
};
export const posDaybookKinds: Record<Field, HeaderKind> = {
  time: "text",
  receipt: "text",
  kind: "text",
  location: "text",
  amountUsd: "number",
  amountZmw: "number",
  notes: "text",
};

export function posDaybookType(voucher: Voucher) {
  return voucher.voucherType === "Sales" ? posText("pos.sale") : posText("pos.transfer");
}

export function posDaybookLocation(voucher: Voucher) {
  return voucher.locationName || posText("pos.location", { locationId: voucher.locationId });
}

/** The same local 24-hour minute is used by the cell, the options and the sort. */
export function posDaybookTime(voucher: Voucher): string | null {
  const time = voucher.createdAt ? new Date(voucher.createdAt) : null;
  return time && isValid(time) ? format(time, "yyyy-MM-dd HH:mm") : null;
}

export function posDaybookNotes(voucher: Voucher): string | null {
  return voucher.description?.replace(/\s+/g, " ").trim() || null;
}

/** Stable posted sale amounts, split by explicit currency and independent of the display-currency formatter. */
export function posDaybookUsdAmount(voucher: Voucher): string | null {
  if (voucher.voucherType !== "Sales" || voucher.currency !== "USD") return null;
  const amount = Number(voucher.totalAmount);
  return Number.isFinite(amount) ? String(amount) : null;
}

export function posDaybookZmwAmount(voucher: Voucher): string | null {
  if (voucher.voucherType !== "Sales" || voucher.currency !== "ZMW") return null;
  const amount = postedPosZmwAmount(voucher);
  return amount === null ? null : String(amount);
}

export const posDaybookValues: ColumnValues<Voucher, Field> = {
  time: posDaybookTime,
  receipt: (v) => v.voucherNumber || null,
  kind: posDaybookType,
  location: posDaybookLocation,
  amountUsd: posDaybookUsdAmount,
  amountZmw: posDaybookZmwAmount,
  notes: posDaybookNotes,
};

/** POS reads the existing unpaginated, server-authorized date window. */
export function readCompletePosDaybook(body: unknown): Voucher[] {
  if (!Array.isArray(body)) throw new Error(posText("pos.theServerDidNot"));
  return body;
}
