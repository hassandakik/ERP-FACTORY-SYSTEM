import { STOCK_TRANSFER_PATHS } from "@/lib/api/stockTransferPaths";
import { API } from "@/lib/api/endpoints";
import { toIsoLocalDate } from "@/lib/format";
import { saveStockTransferEdit } from "@/lib/stockTransferEdit";
import type { Location, StockTransferFormData } from "../stocktransferform/types";
import type { TransferFormServices } from "./transferFormTypes";

type Request = TransferFormServices["modeApiRequest"];
type TransferEntry = StockTransferFormData["entries"][number];

/** The fields of one form line that the offline stock transfer submission sends. */
const transferItem = ({ stockItemId, sourceLocationId, quantity, rate }: TransferEntry) => ({
  stockItemId,
  sourceLocationId,
  quantity,
  rate,
});

interface TransferLines {
  locations: readonly Location[];
  validEntries: StockTransferFormData["entries"];
  totalAmount: string;
}

function transferDescription(data: StockTransferFormData, locations: readonly Location[]) {
  const destLoc = locations.find((l) => l.id === data.destinationLocationId);
  return data.notes?.trim() || `Stock transfer to ${destLoc?.name || ""}`;
}

/**
 * One offline transfer including its lines. Never creates a separate voucher header, nor queues
 * the tail of a live transfer.
 */
export async function createTransferOffline(
  modeApiRequest: Request,
  data: StockTransferFormData,
  validEntries: StockTransferFormData["entries"]
) {
  const result = await modeApiRequest("POST", API.stockTransfers.root.path, {
    destinationLocationId: data.destinationLocationId,
    effectiveDate: toIsoLocalDate(data.voucherDate),
    notes: data.notes || "",
    optional: data.optional,
    allowNegativeInventory: false,
    items: validEntries.map(transferItem),
  });
  return result.json();
}

/** Keep the header and lines in one transaction, including when a shortage is declined. */
export async function createTransfer(
  modeApiRequest: Request,
  data: StockTransferFormData,
  { locations, validEntries }: TransferLines & { companyId: number | undefined }
) {
  const response = await modeApiRequest("POST", API.stockTransfers.root.path, {
    destinationLocationId: data.destinationLocationId,
    voucherDate: toIsoLocalDate(data.voucherDate),
    notes: transferDescription(data, locations),
    optional: data.optional,
    clientRequestId: crypto.randomUUID(),
    items: validEntries.map(transferItem),
  });
  return (await response.json()).voucher;
}

/** Saves an edit, and finalizes the voucher when the user turned "optional" off. */
export async function updateTransfer(
  modeApiRequest: Request,
  data: StockTransferFormData,
  {
    voucherId,
    transferId,
    wasOptional,
    locations,
    validEntries,
    totalAmount,
  }: TransferLines & { voucherId: number; transferId: number | undefined; wasOptional: boolean }
) {
  const wantOptional = data.optional;
  await saveStockTransferEdit(modeApiRequest, {
    voucherId,
    transferId,
    header: {
      voucherDate: toIsoLocalDate(data.voucherDate),
      description: transferDescription(data, locations),
      totalAmount,
      ...(wantOptional ? { optional: true } : {}),
    },
    lines: {
      destinationLocationId: data.destinationLocationId,
      notes: data.notes || "",
      items: validEntries.map(transferItem),
    },
  });
  if (wasOptional && !wantOptional) await modeApiRequest("POST", STOCK_TRANSFER_PATHS.finalizeVoucher(voucherId), {});
  return { id: voucherId };
}
