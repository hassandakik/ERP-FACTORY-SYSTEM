import { confirmAction } from "@/components/ConfirmHost";
import { stockTransferOrderText } from "@/i18n/catalog/stock-transfer-order";

/** One item whose source location holds less than the transfer takes. */
export interface TransferShortage {
  source: number;
  item: number;
  available: string;
  required: string;
  closing: string;
}

/** Asks whether to post a transfer that leaves its source stock negative; throws when the user declines. */
export async function confirmTransferShortage(shortages: readonly TransferShortage[]): Promise<void> {
  const confirmed = await confirmAction({
    title: stockTransferOrderText("stock-transfer-order.postWithNegativeStock"),
    description: stockTransferOrderText("stock-transfer-order.chargesPostWithMovement"),
    details: shortages.map(({ source, item, available, required, closing }) => ({
      label: stockTransferOrderText("stock-transfer-order.shortageLocationItem", { location: source, item }),
      value: `${available} − ${required} = ${closing}`,
    })),
  });
  if (!confirmed) throw new Error(stockTransferOrderText("stock-transfer-order.postingCancelled"));
}
