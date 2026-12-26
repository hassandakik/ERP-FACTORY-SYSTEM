import { formatNumber } from "@/lib/formatNumber";
import { stockTransferOrderText } from "@/i18n/catalog/stock-transfer-order";
import type { OrderItem } from "../stocktransferorder/types";

/** Every reason the order cannot be submitted yet; empty when it is ready. */
export function transferOrderErrors(orderItems: OrderItem[], destinationLocationId: number | null): string[] {
  const errors: string[] = [];
  if (!destinationLocationId) errors.push(stockTransferOrderText("stock-transfer-order.pleaseSelectADestination"));
  if (orderItems.length === 0) errors.push(stockTransferOrderText("stock-transfer-order.orderIsEmptyPlease"));

  for (const item of orderItems) {
    if (item.quantity > item.availableQty) {
      errors.push(
        stockTransferOrderText("stock-transfer-order.fromRequestedButOnly", {
          stockItemName: item.stockItemName,
          sourceLocationName: item.sourceLocationName,
          quantity: formatNumber(item.quantity, 0),
          availableQty: formatNumber(item.availableQty, 0),
        })
      );
    }
    if (item.sourceLocationId === destinationLocationId) {
      errors.push(
        stockTransferOrderText("stock-transfer-order.sourceAndDestinationCannot", {
          stockItemName: item.stockItemName,
        })
      );
    }
  }
  return errors;
}
