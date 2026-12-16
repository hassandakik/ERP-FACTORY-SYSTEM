// Extracted from ./containerDocumentsRoutes.ts
import { loadContainersExportDetails } from "../../storage/containers-store/loadContainersExportDetails";

export function appendOffloadWorksheetRows(
  details: Awaited<ReturnType<typeof loadContainersExportDetails>>,
  containerId: number,
  sheetData: unknown[][],
  includeCosts: boolean
) {
  const offloadRecord = details.offloadByContainer.get(containerId);
  if (offloadRecord) {
    const locationName = details.locationNames.get(offloadRecord.locationId);
    sheetData.push(["OFFLOAD DETAILS"]);
    sheetData.push(["Location", locationName || ""]);
    if (includeCosts) {
      sheetData.push(["Duties", offloadRecord.duties]);
      sheetData.push(["Office Charges", offloadRecord.officeCharges]);
      sheetData.push(["Transfer Charges", offloadRecord.transferCharges]);
      sheetData.push(["Transport Fees", offloadRecord.transportFees]);
      sheetData.push(["Total Charges", offloadRecord.totalCharges]);
    }
    sheetData.push(["Total Bales", offloadRecord.totalBales]);
    if (includeCosts) sheetData.push(["Additional Cost/Bale", offloadRecord.additionalCostPerBale]);
    sheetData.push(["Offloaded At", offloadRecord.offloadedAt?.toISOString() || ""]);
    sheetData.push([]);

    appendItems(details, offloadRecord.id, sheetData, includeCosts);
  }
}
function appendItems(
  details: Awaited<ReturnType<typeof loadContainersExportDetails>>,
  offloadId: number,
  sheetData: unknown[][],
  includeCosts: boolean
) {
  const offloadItems = details.offloadItemsByOffload.get(offloadId) ?? [];

  if (offloadItems.length > 0) {
    sheetData.push(["OFFLOAD ITEMS"]);
    sheetData.push(["Stock Code", "Item Name", "Quantity", ...(includeCosts ? ["Rate", "Total Value"] : [])]);
    for (const item of offloadItems) {
      const stockItem = details.stockItems.get(item.stockItemId);
      sheetData.push([
        stockItem?.code || "",
        stockItem?.name || "",
        item.quantity,
        ...(includeCosts ? [item.rate, item.totalValue] : []),
      ]);
    }
  }
}
