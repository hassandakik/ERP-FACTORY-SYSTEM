// Extracted from ./stockTransferImportRoutes.ts
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { sendTransferWhatsApp } from "../../helpers/sendTransferWhatsApp";
import { type Decimal } from "../stockTransferImportQuantity";
import { voidAsync } from "@shared/voidAsync";

export function scheduleTransferNotice(
  processedItems: ReadonlyArray<{ stockItemId: number; quantity: Decimal }>,
  multiSourceVoucherNumber: string,
  destinationLocationId: number,
  destLocation: { name: string },
  waDateMs: string
) {
  // Fire-and-forget: send transfer image to destination WA group
  if (multiSourceVoucherNumber) {
    const waItemsMs = processedItems.map((i) => ({
      stockItemId: i.stockItemId,
      quantity: i.quantity.toNumber(),
    }));
    const waVoucherMs = multiSourceVoucherNumber;
    const waDstNameMs = destLocation.name;
    const waDstIdMs = destinationLocationId;
    setImmediate(
      voidAsync(async () => {
        try {
          await sendTransferWhatsApp({
            destinationLocationId: waDstIdMs,
            sourceLocationName: "Multiple Sources",
            destLocationName: waDstNameMs,
            items: waItemsMs,
            voucherNumber: waVoucherMs,
            voucherDate: waDateMs,
          });
        } catch (e: unknown) {
          logger.error("[TransferWA] Failed to send:", { error: getErrorMessage(e) });
        }
      })
    );
  }
}
