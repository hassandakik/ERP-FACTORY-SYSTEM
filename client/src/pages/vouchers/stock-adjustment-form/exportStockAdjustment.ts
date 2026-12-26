import { toIsoLocalDate } from "@/lib/format";
import type { useToast } from "@/hooks/use-toast";
import { exportFileName } from "@/lib/exportFile";
import { vouchersText } from "@/i18n/catalog/vouchers";
import type { StockAdjustmentFormData } from "../stockadjustmentform/types";

/** Writes the production/consumption form to a workbook, one row per item or one summary row. */
export async function exportStockAdjustment({
  detailed,
  formData,
  locations,
  toast,
}: {
  detailed: boolean;
  formData: StockAdjustmentFormData;
  locations: { id: number; name: string }[];
  toast: ReturnType<typeof useToast>["toast"];
}) {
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
  const locationName = locations.find((l) => l.id === formData.locationId)?.name || "";
  if (detailed) {
    const exportData = validEntries.map((entry) => adjustmentExportData(entry, voucherDate, locationName, formData));
    const worksheet = utils.json_to_sheet(exportData);
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, worksheet, "Production-Consumption Detailed");
    const fileName = exportFileName("production consumption detailed", "xlsx", { date: voucherDate });
    await writeFile(workbook, fileName);
    toast({
      title: vouchersText("vouchers.exportSuccessful"),
      description: vouchersText("vouchers.downloadedWithItems", {
        fileName,
        count: String(validEntries.length),
      }),
    });
  } else {
    const consumeTotal = validEntries
      .filter((e) => e.type?.toUpperCase() === "CONSUME")
      .reduce((sum: number, e) => sum + parseFloat(e.quantity) * parseFloat(e.rate || "0"), 0);
    const produceTotal = validEntries
      .filter((e) => e.type?.toUpperCase() === "PRODUCE")
      .reduce((sum: number, e) => sum + parseFloat(e.quantity) * parseFloat(e.rate || "0"), 0);
    const exportData = [
      {
        "Voucher Type": "Production/Consumption",
        Date: voucherDate,
        Location: locationName,
        "Consumption Total": consumeTotal.toFixed(2),
        "Production Total": produceTotal.toFixed(2),
        "Number of Items": validEntries.length,
        Notes: formData.notes || "",
        Optional: formData.optional ? "Yes" : "No",
      },
    ];
    const worksheet = utils.json_to_sheet(exportData);
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, worksheet, "Production-Consumption Summary");
    const fileName = exportFileName("production consumption summary", "xlsx", { date: voucherDate });
    await writeFile(workbook, fileName);
    toast({
      title: vouchersText("vouchers.exportSuccessful"),
      description: vouchersText("vouchers.downloaded", { fileName }),
    });
  }
}

function adjustmentExportData(
  entry: {
    type: "CONSUME" | "PRODUCE";
    stockItemId: number;
    stockItemCode: string;
    stockItemName: string;
    quantity: string;
    rate: string;
  },
  voucherDate: string,
  locationName: string,
  formData: {
    voucherDate: Date;
    locationId: number;
    entries: {
      type: "CONSUME" | "PRODUCE";
      stockItemId: number;
      stockItemCode: string;
      stockItemName: string;
      quantity: string;
      rate: string;
    }[];
    optional: boolean;
    notes?: string | undefined;
  }
): {
  "Entry Type": string;
  Date: string;
  Location: string;
  "Item Code": string;
  "Item Name": string;
  Quantity: string;
  Rate: string;
  Amount: string;
  Notes: string;
  Optional: string;
} {
  return {
    "Entry Type": entry.type?.toUpperCase() === "CONSUME" ? "Consumption" : "Production",
    Date: voucherDate,
    Location: locationName,
    "Item Code": entry.stockItemCode || "",
    "Item Name": entry.stockItemName || "",
    Quantity: parseFloat(entry.quantity).toFixed(2),
    Rate: parseFloat(entry.rate || "0").toFixed(2),
    Amount: (parseFloat(entry.quantity) * parseFloat(entry.rate || "0")).toFixed(2),
    Notes: formData.notes || "",
    Optional: formData.optional ? "Yes" : "No",
  };
}
