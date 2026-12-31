import { errorToast } from "@/lib/errorToast";
// Extracted from ./useContainerDetailModel.tsx: container Excel export and price-import handlers.
import { getErrorDetails } from "@shared/errorUtils";
import { downloadContainerPackingList } from "@/lib/containerPackingListExcel";
import type { useToast } from "@/hooks/use-toast";
import type { ContainerPriceImportPreviewRow } from "./useContainerDetailModel";
import { containersText } from "@/i18n/catalog/containers";

export async function exportContainerWithoutCost({
  toast,
  containerId,
}: {
  toast: ReturnType<typeof useToast>["toast"];
  containerId: string | undefined;
}) {
  if (!navigator.onLine) {
    toast(errorToast(containersText("containers.notAvailableOffline"), containersText("containers.exportsRequire")));
    return;
  }
  try {
    const response = await fetch(`/api/containers/${containerId}/export`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Export failed");
    const resolveSupplierLabel = () =>
      data.supplier?.code ||
      data.container?.supplierCode ||
      data.supplier?.legalName ||
      data.container?.supplierName ||
      "";
    type ExportItem = { stockItemCode?: string; stockItemName?: string; quantity: string };
    const orders: { lineItems?: ExportItem[] }[] = data.purchaseOrders || [];
    await downloadContainerPackingList({
      supplier: resolveSupplierLabel(),
      containerNumber: data.container?.containerNumber || "",
      truckNumber: data.container?.numberPlate || data.container?.truckNumber || "",
      items: orders
        .flatMap((order) => order.lineItems || [])
        .map((item) => ({
          code: item.stockItemCode || "",
          name: item.stockItemName || "",
          quantity: parseFloat(item.quantity) || 0,
        })),
    });

    toast({ title: containersText("containers.noCostExport") });
  } catch (error) {
    toast(errorToast(containersText("containers.exportFailed"), getErrorDetails(error).message));
  }
}

export async function importContainerPriceFile({
  setPriceImportError,
  setPriceImportPreview,
  setPriceImportParsing,
  file,
  pricePreviewMutation,
}: {
  setPriceImportError: React.Dispatch<React.SetStateAction<string | null>>;
  setPriceImportPreview: React.Dispatch<React.SetStateAction<ContainerPriceImportPreviewRow[] | null>>;
  setPriceImportParsing: React.Dispatch<React.SetStateAction<boolean>>;
  file: File;
  pricePreviewMutation: { mutate: (rows: { barcode: string; price: string }[]) => void };
}) {
  const { read: readExcel } = await import("@/lib/excelHelper");
  setPriceImportError(null);
  setPriceImportPreview(null);
  setPriceImportParsing(true);
  try {
    const wb = await readExcel(file);
    const sheetName = wb.SheetNames[0];
    const sheet = wb.Sheets[sheetName];
    const rows: { barcode: string; price: string }[] = [];
    let barcodeCol = -1;
    let priceCol = -1;
    let headerRow = -1;

    sheet.eachRow((row, rowNumber: number) => {
      const vals = row.values as unknown[];
      if (headerRow === -1) {
        vals.forEach((cell, colIdx: number) => {
          const v = String(cell || "")
            .toLowerCase()
            .trim();
          if (v === "barcode" || v === "barcodes" || v === "bar_code" || v === "code") barcodeCol = colIdx;
          if (v === "price" || v === "new_price" || v === "newprice" || v === "unit_price" || v === "unit price")
            priceCol = colIdx;
        });
        if (barcodeCol !== -1 && priceCol !== -1) {
          headerRow = rowNumber;
        }
        return;
      }
      const barcode = String(vals[barcodeCol] ?? "").trim();
      const price = String(vals[priceCol] ?? "").trim();
      if (barcode) rows.push({ barcode, price });
    });

    if (rows.length === 0 && (barcodeCol === -1 || priceCol === -1)) {
      const headerKeywords = [
        "barcode",
        "barcodes",
        "bar_code",
        "code",
        "price",
        "new_price",
        "newprice",
        "unit_price",
        "unit price",
      ];
      sheet.eachRow((row) => {
        const vals = row.values as unknown[];
        const firstCell = String(vals[1] ?? "")
          .toLowerCase()
          .trim();
        if (headerKeywords.includes(firstCell)) return;
        const barcode = String(vals[1] ?? "").trim();
        const price = String(vals[2] ?? "").trim();
        if (barcode) rows.push({ barcode, price });
      });
      if (rows.length === 0) {
        setPriceImportError(containersText("containers.couldNotDetectColumns"));
        setPriceImportParsing(false);
        return;
      }
    }

    if (rows.length === 0) {
      setPriceImportError(containersText("containers.noDataRowsFound"));
      setPriceImportParsing(false);
      return;
    }

    pricePreviewMutation.mutate(rows);
  } catch (err) {
    setPriceImportError(containersText("containers.couldNotReadExcelFile", { message: getErrorDetails(err).message }));
  } finally {
    setPriceImportParsing(false);
  }
}
