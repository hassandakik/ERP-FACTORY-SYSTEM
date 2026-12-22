import { HttpError } from "../../lib/httpHandlers";
import type { Request } from "express";
import type { PurchaseOrderItemInput } from "./purchaseOrderItemsUpdate";

export function retiredVoucher(linkedVoucher: { deletedAt: Date | null; voucherDate: string; totalAmount: string }) {
  return !linkedVoucher || !!linkedVoucher.deletedAt;
}

export function parentAccount(req: Request) {
  return req.body.freightParentAccountId !== undefined
    ? {
        freightParentAccountId:
          req.body.freightParentAccountId === null ? null : Number(req.body.freightParentAccountId),
      }
    : {};
}

export function ownAccount(req: Request) {
  return req.body.freightOwnAccountId !== undefined
    ? {
        freightOwnAccountId: req.body.freightOwnAccountId === null ? null : Number(req.body.freightOwnAccountId),
      }
    : {};
}

export function freightPayer(req: Request) {
  return req.body.freightPaidBy !== undefined ? { freightPaidBy: req.body.freightPaidBy } : {};
}

export function detectChargeChanges(req: Request) {
  const chargesWereEdited =
    req.body.freight !== undefined ||
    req.body.surcharge !== undefined ||
    req.body.fumigation !== undefined ||
    req.body.documentCharges !== undefined ||
    req.body.discount !== undefined ||
    req.body.otherCharges !== undefined;
  return chargesWereEdited;
}

export function changedName(
  item: PurchaseOrderItemInput,
  stored: { id: number; stockItemId: number; itemName: string; quantity: string; rate: string; lineTotal: string }
) {
  return item.itemName != null && item.itemName !== stored.itemName ? item.itemName : undefined;
}

export function checkItemName(
  item: PurchaseOrderItemInput,
  currentLineItems: {
    id: number;
    stockItemId: number;
    itemName: string;
    quantity: string;
    rate: string;
    lineTotal: string;
  }[]
) {
  if (item.itemName != null) {
    const matchesExistingLabel = currentLineItems.some((line) => line.itemName === item.itemName);
    if (!matchesExistingLabel) {
      throw new HttpError(409, "Name changes on an offloaded purchase line require its original line ID.");
    }
  }
}

export function inspectReceipt(
  lockedContainer: { id: number; status: string | null } | undefined,
  hasActiveOffload: boolean,
  nativeZmw: boolean
) {
  const receiptPosted = lockedContainer?.status === "OFFLOADED" || hasActiveOffload;
  if (nativeZmw && receiptPosted) {
    throw new HttpError(409, "Reverse the offload before editing native Kwacha purchase quantities or prices.");
  }
  return receiptPosted;
}

export function requireLockedContainer(lockedContainer: { id: number; status: string | null }) {
  if (!lockedContainer) {
    throw new HttpError(404, "Container not found for this purchase order");
  }
}
