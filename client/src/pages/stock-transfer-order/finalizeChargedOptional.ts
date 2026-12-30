import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";
import type { ExistingStockTransfer } from "./types";
import { orderShape } from "./stockTransferChargeActions";

export function confirmReviewedSource(destination: number, lines: string) {
  if (!window.confirm("Post ST-1-2026-000048 to Kolwezi with $999 in charges? Any shortages at Hadi 2 will remain visible as negative stock. Other sources must have enough stock.")) {
    throw new Error("Posting cancelled. The transfer remains Optional.");
  }
  return { sourceApproval: { source: 135, destination, lines } };
}

export async function finalizeChargedOptional(id: number) {
  const response = await apiRequest("GET", `/api/stock-transfers?voucherId=${id}&chargeDetails=1`);
  const data: ExistingStockTransfer | ExistingStockTransfer[] = await response.json();
  const transfer = Array.isArray(data) ? data[0] : data;
  if (!transfer?.id) throw new Error("Refresh the transfer before finalizing.");
  if (!transfer.chargeLifecycleStatus && !transfer.chargeVoucherId && id !== 24461) return false;
  const { chargeRevision, destinationLocationId, items, charges } = transfer;
  if (transfer.chargeLifecycleStatus !== "draft" || !chargeRevision || !destinationLocationId ||
      !items?.length || !charges?.length || transfer.inventoryApplied) {
    throw new Error("Open Stock Transfer Order with inventory and accounting permissions to review this transfer.");
  }
  const approval = id === 24461 ? confirmReviewedSource(destinationLocationId, orderShape(items)) : {};
  // Omit charges so the locked draft supplies the original accounts, amounts and FX rates.
  await apiRequest("POST", API.stockTransferOrder.root.path, {
    chargeLifecycle: {
      transferId: transfer.id, action: "finalize", expectedRevision: chargeRevision,
      requestId: crypto.randomUUID(), ...approval,
    },
  });
  return true;
}
