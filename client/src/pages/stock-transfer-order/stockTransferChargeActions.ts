import type { ExistingStockTransfer, ExistingVoucherHeader, OrderItem } from "../stocktransferorder/types";
import { chargeAmountUsd, isTransferBaleUnit, type StockTransferCharge } from "./stockTransferCharges";

export function transferChargeRows(charges: readonly StockTransferCharge[]) {
  const rows = charges.map((charge) => ({
    description: charge.description.trim(),
    debitAccountId: Number(charge.debitAccountId),
    creditAccountId: Number(charge.creditAccountId),
    amount: charge.amount,
    currency: charge.currency,
    fxRateToUsd: charge.fxRateToUsd,
  }));
  if (
    rows.some(
      (row, index) =>
        !row.description ||
        !row.debitAccountId ||
        !row.creditAccountId ||
        row.debitAccountId === row.creditAccountId ||
        chargeAmountUsd(charges[index]) === null
    )
  ) {
    throw new Error(
      "Complete each charge with Inventory, a liability account, a positive amount and any required exchange rate."
    );
  }
  return rows;
}

function storedChargeRequestId(key: string) {
  const id = localStorage.getItem(key) || crypto.randomUUID();
  localStorage.setItem(key, id);
  return id;
}

export function newTransferChargeRequest(
  charges: readonly StockTransferCharge[],
  orderItems: OrderItem[],
  draftKey: string | null
) {
  if (charges.length === 0) {
    try {
      const existingId = draftKey ? localStorage.getItem(`${draftKey}:charge-request`) : null;
      return existingId ? { clientRequestId: existingId } : {};
    } catch {
      return {};
    }
  }
  if (!navigator.onLine) throw new Error("Go online before saving or posting a charged order.");
  if (!orderItems.every((item) => isTransferBaleUnit(item.uom)))
    throw new Error("Charges can only be allocated to bale items.");
  if (!draftKey) throw new Error("Unable to store a safe retry ID for this order.");
  return { charges: transferChargeRows(charges), clientRequestId: storedChargeRequestId(`${draftKey}:charge-request`) };
}

export interface ChargeOrderForm {
  orderItems: OrderItem[];
  destinationLocationId: number;
  voucherDate: string;
  optional: boolean;
  reverseCharges?: boolean;
}

function orderShape(items: NonNullable<ExistingStockTransfer["items"]>) {
  return items
    .map((item) => `${item.sourceLocationId}:${item.stockItemId}:${Number(item.quantity)}`)
    .sort()
    .join("|");
}

export function transferChargeLifecycleRequest(
  transfer: ExistingStockTransfer,
  originalVoucher: ExistingVoucherHeader | undefined,
  data: ChargeOrderForm,
  charges: readonly StockTransferCharge[],
  draftKey: string | null
) {
  const { chargeRevision, chargeLifecycleStatus } = transfer;
  if (!navigator.onLine) throw new Error("Go online before changing a charged order.");
  if (!chargeRevision || !chargeLifecycleStatus || chargeLifecycleStatus === "reversed" || !draftKey) {
    throw new Error("This charged order is read-only or has already been reversed.");
  }
  if (
    !data.reverseCharges &&
    (data.destinationLocationId !== transfer.destinationLocationId ||
      orderShape(data.orderItems) !== orderShape(transfer.items ?? []) ||
      data.voucherDate !== originalVoucher?.voucherDate?.slice(0, 10))
  ) {
    throw new Error(
      "This action edits charges only. Reload the order to restore its existing items, locations and date."
    );
  }
  const action = data.reverseCharges
    ? "reverse"
    : chargeLifecycleStatus === "posted"
      ? "revise"
      : data.optional
        ? "save-draft"
        : "finalize";
  if (action === "reverse" && chargeLifecycleStatus !== "posted")
    throw new Error("Only posted charged orders can be reversed.");
  const key = `${draftKey}:charge-request:${chargeRevision}:${action}`;
  return {
    chargeLifecycle: {
      transferId: transfer.id,
      action,
      expectedRevision: chargeRevision,
      requestId: storedChargeRequestId(key),
      ...(data.reverseCharges ? {} : { charges: transferChargeRows(charges) }),
    },
  };
}
