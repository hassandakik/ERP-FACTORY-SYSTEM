import { stockTransferChargeText } from "@/i18n/catalog/stock-transfer-charges";
import type { ExistingStockTransfer, ExistingVoucherHeader, OrderItem } from "./types";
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
  clearDraftCharges?: boolean;
  reverseCharges?: boolean;
}

export function orderShape(items: NonNullable<ExistingStockTransfer["items"]>) {
  return items
    .map((item) => `${item.sourceLocationId}:${item.stockItemId}:${Number(item.quantity)}`)
    .sort()
    .join("|");
}

function canChangeDate(
  header: ExistingVoucherHeader | undefined,
  data: ChargeOrderForm,
  transfer: ExistingStockTransfer
) {
  return header?.optional || (data.optional && transfer.chargeLifecycleStatus === "posted");
}

/** Stock lines stay fixed. Only an Optional order can take a new date. */
function orderDateEdit(
  transfer: ExistingStockTransfer,
  originalVoucher: ExistingVoucherHeader | undefined,
  data: ChargeOrderForm
): { dateChange?: { from: string; to: string } } {
  if (data.reverseCharges) return {};
  const changedOrder =
    data.destinationLocationId !== transfer.destinationLocationId ||
    orderShape(data.orderItems) !== orderShape(transfer.items ?? []);
  const from = originalVoucher?.voucherDate?.slice(0, 10);
  if (changedOrder || !from) throw new Error(stockTransferChargeText("chargesOnly"));
  if (data.voucherDate === from) return {};
  if (!canChangeDate(originalVoucher, data, transfer)) throw new Error(stockTransferChargeText("chargesOnly"));
  return { dateChange: { from, to: data.voucherDate } };
}

/** The saved order the server must still find when charges are first attached. */
function expectedOrder(originalVoucher: ExistingVoucherHeader | undefined, data: ChargeOrderForm) {
  const optional = originalVoucher?.optional === true;
  if (!originalVoucher?.voucherDate || (data.optional && !optional)) {
    throw new Error(stockTransferChargeText("chargesOnly"));
  }
  return {
    voucherDate: originalVoucher.voucherDate.slice(0, 10),
    destinationLocationId: data.destinationLocationId,
    optional,
    lines: orderShape(data.orderItems),
  };
}

function chargeLifecycleAction(status: ExistingStockTransfer["chargeLifecycleStatus"], data: ChargeOrderForm) {
  if (data.reverseCharges) {
    if (status !== "posted") throw new Error(stockTransferChargeText("postedOnly"));
    return "reverse" as const;
  }
  if (status === "reversed") return data.optional ? ("reopen" as const) : ("repost" as const);
  if (status === "posted") return data.optional ? ("make-optional" as const) : ("revise" as const);
  return data.optional ? ("save-draft" as const) : ("finalize" as const);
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
  if (!chargeLifecycleStatus && !transfer.chargeVoucherId && !chargeRevision && draftKey && charges.length) {
    if (transfer.workflowOrigin !== "stock_transfer_order" || data.reverseCharges) {
      throw new Error(stockTransferChargeText("readOnly"));
    }
    const dateEdit = orderDateEdit(transfer, originalVoucher, data);
    return {
      chargeLifecycle: {
        transferId: transfer.id,
        action: "attach",
        ...dateEdit,
        expectedRevision: 0,
        expectedOrder: expectedOrder(originalVoucher, data),
        keepDraft: data.optional,
        requestId: storedChargeRequestId(`${draftKey}:charge-request:0:attach`),
        charges: transferChargeRows(charges),
      },
    };
  }
  if (!chargeRevision || !chargeLifecycleStatus || !draftKey) {
    throw new Error(stockTransferChargeText("readOnly"));
  }
  const dateEdit = orderDateEdit(transfer, originalVoucher, data);
  const action = chargeLifecycleAction(chargeLifecycleStatus, data);
  const key = `${draftKey}:charge-request:${chargeRevision}:${action}`;
  return {
    chargeLifecycle: {
      transferId: transfer.id,
      action,
      ...dateEdit,
      expectedRevision: chargeRevision,
      ...(data.clearDraftCharges && chargeLifecycleStatus === "draft" && charges.length === 0
        ? { clearDraftCharges: true }
        : {}),
      requestId: storedChargeRequestId(key),
      ...(data.reverseCharges ? {} : { charges: transferChargeRows(charges) }),
    },
  };
}
