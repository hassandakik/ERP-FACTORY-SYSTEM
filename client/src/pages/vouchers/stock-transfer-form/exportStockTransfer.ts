import { toIsoLocalDate } from "@/lib/format";
import { exportFileName } from "@/lib/exportFile";
import { vouchersText } from "@/i18n/catalog/vouchers";
import type { Location, StockTransferFormData } from "../stocktransferform/types";
import type { TransferFormServices } from "./transferFormTypes";

/** Downloads the transfer on screen, saved or not: one row per line, or one summary row. */
export async function exportStockTransfer(
  detailed: boolean,
  formData: StockTransferFormData,
  locations: readonly Location[],
  toast: TransferFormServices["toast"]
) {
  const { utils, writeFile } = await import("@/lib/excelHelper");
  const voucherDate = toIsoLocalDate(formData.voucherDate || new Date());
  const validEntries = formData.entries.filter((e) => e.stockItemId > 0 && parseFloat(e.quantity) > 0);
  if (validEntries.length === 0) {
    toast({
      title: vouchersText("vouchers.noDataToExport"),
      description: vouchersText("vouchers.addAtLeastOne"),
      variant: "destructive",
    });
    return;
  }
  const destLoc = locations.find((l) => l.id === formData.destinationLocationId);
  const destLocationName = destLoc?.name || "";
  if (detailed) {
    const exportData = validEntries.map((entry) => ({
      Date: voucherDate,
      "Source Location": entry.sourceLocationName || "",
      "Destination Location": destLocationName,
      "Item Code": entry.stockItemCode || "",
      "Item Name": entry.stockItemName || "",
      Quantity: parseFloat(entry.quantity).toFixed(2),
      Rate: parseFloat(entry.rate || "0").toFixed(2),
      Amount: (parseFloat(entry.quantity) * parseFloat(entry.rate || "0")).toFixed(2),
      Notes: formData.notes || "",
      Optional: formData.optional ? "Yes" : "No",
    }));
    const worksheet = utils.json_to_sheet(exportData);
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, worksheet, "Stock Transfer Detailed");
    const fileName = exportFileName("stock transfer detailed", "xlsx", { date: voucherDate });
    await writeFile(workbook, fileName);
    toast({
      title: vouchersText("vouchers.exportSuccessful"),
      description: vouchersText("vouchers.downloadedWithItems", {
        fileName,
        count: String(validEntries.length),
      }),
    });
  } else {
    const totalQty = validEntries.reduce((sum: number, e) => sum + parseFloat(e.quantity), 0);
    const totalAmount = validEntries.reduce(
      (sum: number, e) => sum + parseFloat(e.quantity) * parseFloat(e.rate || "0"),
      0
    );
    const exportData = [
      {
        "Voucher Type": "Stock Transfer",
        Date: voucherDate,
        "Destination Location": destLocationName,
        "Total Items": validEntries.length,
        "Total Quantity": totalQty.toFixed(2),
        "Total Amount": totalAmount.toFixed(2),
        Notes: formData.notes || "",
        Optional: formData.optional ? "Yes" : "No",
      },
    ];
    const worksheet = utils.json_to_sheet(exportData);
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, worksheet, "Stock Transfer Summary");
    const fileName = exportFileName("stock transfer summary", "xlsx", { date: voucherDate });
    await writeFile(workbook, fileName);
    toast({
      title: vouchersText("vouchers.exportSuccessful"),
      description: vouchersText("vouchers.downloaded", { fileName }),
    });
  }
}
