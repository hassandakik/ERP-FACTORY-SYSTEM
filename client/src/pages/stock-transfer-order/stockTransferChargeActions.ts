import { stockTransferChargeText } from "@/i18n/catalog/stock-transfer-charges";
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
    throw new Error(stockTransferChargeText("requiredCharge"));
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
  if (!navigator.onLine) throw new Error(stockTransferChargeText("onlineSave"));
  if (!orderItems.every((item) => isTransferBaleUnit(item.uom))) throw new Error(stockTransferChargeText("baleItems"));
  if (!draftKey) throw new Error(stockTransferChargeText("retryId"));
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
  if (!navigator.onLine) throw new Error(stockTransferChargeText("onlineChange"));
  if (!chargeRevision || !chargeLifecycleStatus || chargeLifecycleStatus === "reversed" || !draftKey) {
    throw new Error(stockTransferChargeText("readOnly"));
  }
  if (
    !data.reverseCharges &&
    (data.destinationLocationId !== transfer.destinationLocationId ||
      orderShape(data.orderItems) !== orderShape(transfer.items ?? []) ||
      data.voucherDate !== originalVoucher?.voucherDate?.slice(0, 10))
  ) {
    throw new Error(stockTransferChargeText("chargesOnly"));
  }
  const action = data.reverseCharges
    ? "reverse"
    : chargeLifecycleStatus === "posted"
      ? "revise"
      : data.optional
        ? "save-draft"
        : "finalize";
  if (action === "reverse" && chargeLifecycleStatus !== "posted")
    throw new Error(stockTransferChargeText("postedOnly"));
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
