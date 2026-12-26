import { loadTransfersOfVoucher, readLocationInventory } from "@/api/stockTransfersApi";
import { vouchersText } from "@/i18n/catalog/vouchers";
import type { StockTransferFormData } from "../stocktransferform/types";
import type { TransferFormServices } from "./transferFormTypes";
import type { TransferInventoryItem } from "./useTransferFormDerived";

interface SubmitTransferContext {
  save: (data: StockTransferFormData) => Promise<unknown>;
  toast: TransferFormServices["toast"];
  voucherIdToEdit: number | null;
  /** Whether the saved transfer being edited has already been loaded. */
  originalLoaded: boolean;
}

/** Checks the lines, fills rates left empty from the source location's average, then saves. */
export async function submitTransfer(
  data: StockTransferFormData,
  { save, toast, voucherIdToEdit, originalLoaded }: SubmitTransferContext
) {
  if (!data.destinationLocationId || data.destinationLocationId <= 0) {
    toast({
      title: vouchersText("vouchers.validationError"),
      description: vouchersText("vouchers.pleaseSelectADestination"),
      variant: "destructive",
    });
    return;
  }
  const validEntries = data.entries.filter(
    (e) => e.stockItemId > 0 && e.sourceLocationId > 0 && parseFloat(e.quantity || "0") > 0
  );
  if (validEntries.length === 0) {
    toast({
      title: vouchersText("vouchers.validationError"),
      description: vouchersText("vouchers.pleaseAddAtLeast3"),
      variant: "destructive",
    });
    return;
  }
  await fillMissingRates(validEntries);
  data.entries = data.entries.filter(
    (e) => !(e.stockItemId > 0 && e.sourceLocationId > 0 && parseFloat(e.quantity) === 0)
  );
  if (voucherIdToEdit && !originalLoaded) await fetchOriginalTransfer(voucherIdToEdit);
  await save(data);
}

function needsRate(entry: StockTransferFormData["entries"][number]) {
  return !entry.rate || entry.rate === "0";
}
async function fillMissingRates(validEntries: StockTransferFormData["entries"]) {
  const entriesWithMissingRates = validEntries.filter(needsRate);
  if (entriesWithMissingRates.length > 0) {
    const ratePromises = entriesWithMissingRates.map(async (entry) => {
      try {
        const inventory = await readLocationInventory(entry.sourceLocationId);
        if (inventory) {
          const inv = (inventory as TransferInventoryItem[]).find((item) => item.stockItemId === entry.stockItemId);
          return {
            stockItemId: entry.stockItemId,
            sourceLocationId: entry.sourceLocationId,
            rate: inv?.averageRate || "0",
          };
        }
      } catch {
        // Failure here is non-fatal and the surrounding flow continues deliberately.
      }
      return { stockItemId: entry.stockItemId, sourceLocationId: entry.sourceLocationId, rate: "0" };
    });
    const fetchedRates = await Promise.all(ratePromises);
    for (const entry of validEntries) {
      if (needsRate(entry)) {
        const fetched = fetchedRates.find(
          (r) => r.stockItemId === entry.stockItemId && r.sourceLocationId === entry.sourceLocationId
        );
        if (fetched) entry.rate = fetched.rate;
      }
    }
  }
}

async function fetchOriginalTransfer(voucherId: number | string) {
  try {
    await loadTransfersOfVoucher(voucherId);
  } catch {
    // The edit can still be submitted when the original transfer cannot be loaded.
  }
}
