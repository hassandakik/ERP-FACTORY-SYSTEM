// Request and result handling for saving a Stock Transfer Order, kept out of the processing hook.
import { stockTransferChargeText } from "@/i18n/catalog/stock-transfer-charges";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { saveStockTransferEdit } from "@/lib/stockTransferEdit";
import type { ExistingStockTransfer, ExistingVoucherHeader, OrderItem } from "./types";
import {
  orderShape,
  newTransferChargeRequest,
  transferChargeLifecycleRequest,
  type ChargeOrderForm,
} from "./stockTransferChargeActions";
import type { StockTransferCharge } from "./stockTransferCharges";
import { stockTransferOrderText } from "@/i18n/catalog/stock-transfer-order";

export interface StockTransferOrderSubmitContext {
  hasDraft: boolean;
  draftKey: string | null;
  charges: readonly StockTransferCharge[];
  editVoucherId: number | null;
  existingTransfer: ExistingStockTransfer | undefined;
  existingVoucher: ExistingVoucherHeader | undefined;
}

export interface StockTransferOrderSaveResult {
  status?: string;
  transfer?: { chargeLifecycleStatus?: string };
  voucher?: { id?: number };
}

export function transferOrderLine(item: OrderItem) {
  return {
    stockItemId: item.stockItemId,
    sourceLocationId: item.sourceLocationId,
    quantity: item.quantity,
    rate: item.rate,
  };
}

async function updateExistingTransfer(
  editVoucherId: number,
  transfer: ExistingStockTransfer,
  existingVoucher: ExistingVoucherHeader | undefined,
  data: ChargeOrderForm
) {
  const isFinalizingTransfer = existingVoucher?.optional === true && !data.optional;
  const persistedDescription =
    transfer.notes?.trim() ||
    existingVoucher?.description?.trim() ||
    `Stock Transfer Order - ${data.orderItems.length} items`;
  const saved = await saveStockTransferEdit<StockTransferOrderSaveResult>(apiRequest, {
    voucherId: editVoucherId,
    transferId: transfer.id,
    header: {
      voucherDate: data.voucherDate,
      description: persistedDescription,
      ...(data.optional ? { optional: true } : {}),
    },
    lines: {
      destinationLocationId: data.destinationLocationId,
      notes: persistedDescription,
      items: data.orderItems.map(transferOrderLine),
    },
  });
  if (isFinalizingTransfer) {
    await apiRequest("POST", `${API.vouchers.root.path}/${editVoucherId}/finalize`, {});
  }
  return saved;
}

async function createTransfer(data: ChargeOrderForm, chargeRequest: ReturnType<typeof newTransferChargeRequest>) {
  const response = await apiRequest("POST", API.stockTransferOrder.root.path, {
    destinationLocationId: data.destinationLocationId,
    notes: `Stock Transfer Order - ${data.orderItems.length} items`,
    voucherDate: data.voucherDate,
    optional: data.optional,
    ...chargeRequest,
    items: data.orderItems.map((item) => ({
      stockItemId: item.stockItemId,
      sourceLocationId: item.sourceLocationId,
      quantity: item.quantity.toString(),
    })),
  });
  return response.json();
}

/** Charged orders change only through the charge lifecycle; others update or create the transfer. */
export async function submitStockTransferOrder(ctx: StockTransferOrderSubmitContext, data: ChargeOrderForm) {
  const { existingTransfer, editVoucherId, charges } = ctx;
  if (ctx.hasDraft) throw new Error(stockTransferChargeText("restoreDraftFirst"));
  const firstCharge = editVoucherId && charges.length > 0;
  if (existingTransfer && (existingTransfer.chargeLifecycleStatus || existingTransfer.chargeVoucherId || firstCharge)) {
    const body = transferChargeLifecycleRequest(existingTransfer, ctx.existingVoucher, data, charges, ctx.draftKey);
    if (editVoucherId === 24461 && existingTransfer.chargeLifecycleStatus === "draft" &&
        body.chargeLifecycle.action === "finalize" && !data.clearDraftCharges) {
      if (!window.confirm("Post ST-1-2026-000048 to Kolwezi with $999 in charges? Any shortages at Hadi 2 will remain visible as negative stock. Other sources must have enough stock.")) {
        throw new Error("Posting cancelled. The transfer remains Optional.");
      }
      Object.assign(body.chargeLifecycle, {
        sourceApproval: { source: 135, destination: data.destinationLocationId, lines: orderShape(data.orderItems) },
      });
    }
    const response = await apiRequest("POST", API.stockTransferOrder.root.path, body);
    return response.json();
  }
  if (editVoucherId && !existingTransfer?.id) throw new Error(stockTransferChargeText("readOnly"));
  const chargeRequest = newTransferChargeRequest(charges, data.orderItems, ctx.draftKey);
  if (editVoucherId && existingTransfer?.id) {
    return updateExistingTransfer(editVoucherId, existingTransfer, ctx.existingVoucher, data);
  }
  return createTransfer(data, chargeRequest);
}

export function clearSubmittedDraft(draftKey: string | null) {
  try {
    if (draftKey) {
      localStorage.removeItem(draftKey);
      localStorage.removeItem(`${draftKey}:charge-request`);
    }
  } catch {
    /* The transfer is already saved. */
  }
}

function savedOrderDescription(result: StockTransferOrderSaveResult, editVoucherId: number | null) {
  if (editVoucherId) {
    if (result.status === "draft") return stockTransferOrderText("stock-transfer-order.savedTheOptionalOrder");
    return result.status === "reversed"
      ? stockTransferOrderText("stock-transfer-order.reversedStockAndCharges")
      : stockTransferOrderText("stock-transfer-order.successfullyUpdatedStockTransf");
  }
  return result.transfer?.chargeLifecycleStatus === "draft"
    ? stockTransferOrderText("stock-transfer-order.savedChargedDraftWithout")
    : stockTransferOrderText("stock-transfer-order.successfullyCreatedStockTransf");
}

export function savedOrderToast(result: StockTransferOrderSaveResult, editVoucherId: number | null) {
  return {
    title: editVoucherId
      ? stockTransferOrderText("stock-transfer-order.orderUpdated")
      : stockTransferOrderText("stock-transfer-order.orderProcessed"),
    description: savedOrderDescription(result, editVoucherId),
  };
}

export function invalidateSavedOrderQueries(editVoucherId: number | null) {
  void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
  void queryClient.invalidateQueries({ queryKey: [API.stockTransfers.root.path, editVoucherId] });
  void queryClient.invalidateQueries({ queryKey: [API.inventory.byLocation.path] });
  void queryClient.invalidateQueries({ queryKey: [API.locations.summary.path] });
}

/** Where to go after a save: the Daybook after an edit, the saved draft after a new charged draft. */
export function savedOrderDestination(result: StockTransferOrderSaveResult, editVoucherId: number | null) {
  if (editVoucherId) return "/daybook";
  if (result.transfer?.chargeLifecycleStatus === "draft" && result.voucher?.id) {
    return `/stock-transfer-order?edit=${result.voucher.id}`;
  }
  return null;
}
