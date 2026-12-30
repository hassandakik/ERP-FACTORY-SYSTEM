import { API } from "@/lib/api/endpoints";
import { STOCK_TRANSFER_PATHS } from "@/lib/api/stockTransferPaths";
import { apiRequest } from "@/lib/queryClient";
import type { ExistingStockTransfer } from "./types";

export async function finalizeChargedOptional(id: number) {
  const response = await apiRequest("GET", STOCK_TRANSFER_PATHS.withChargesOfVoucher(id));
  const data: ExistingStockTransfer | ExistingStockTransfer[] = await response.json();
  const transfer = Array.isArray(data) ? data[0] : data;
  if (!transfer?.id) throw new Error("Refresh the transfer before finalizing.");
  if (!transfer.chargeLifecycleStatus && !transfer.chargeVoucherId) return false;
  const { chargeRevision, destinationLocationId, items, charges } = transfer;
  if (
    transfer.chargeLifecycleStatus !== "draft" ||
    !chargeRevision ||
    !destinationLocationId ||
    !items?.length ||
    !charges?.length ||
    transfer.inventoryApplied
  ) {
    throw new Error("Open Stock Transfer Order with inventory and accounting permissions to review this transfer.");
  }
  // Omit charges so the locked draft supplies the original accounts, amounts and FX rates.
  await apiRequest("POST", API.stockTransferOrder.root.path, {
    chargeLifecycle: {
      transferId: transfer.id,
      action: "finalize",
      expectedRevision: chargeRevision,
      requestId: crypto.randomUUID(),
    },
  });
  return true;
}
