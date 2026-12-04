import {
  buildUniversalExcelWorkbook,
  UNIVERSAL_EXCEL_SCHEMA_VERSION,
} from "@shared/universal-excel/engine";
import { excelNumberFormat } from "@shared/universal-excel/numberFormats";
import type {
  SackLocationResult,
  SackLocationStatus,
} from "./retailSackLocationProjection.mjs";
import {
  column,
  excelDocumentDate,
  type SackWorkbookScope,
} from "./retailSackWorkbookColumns";

type LocationExport = Pick<
  SackLocationResult,
  "rows" | "summary" | "total" | "nextOffset"
> & { asOf: string };
type LocationScope = SackWorkbookScope & {
  locations?: ReadonlyMap<number, string>;
  suppliers?: ReadonlyMap<number, string>;
};
const statuses: Record<SackLocationStatus, string> = {
  receiving: "Receiving",
  available: "Available",
  in_transit: "In transit",
  sold: "Sold",
  discarded: "Written off",
};
const costFormat = excelNumberFormat("money", {
  currencyCode: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
});
const cost = (key: string, header: string) => ({
  ...column(key, header, 24, "money"),
  numFmt: costFormat,
});

/** This workbook uses the exact allocated six-decimal costs from Location
 * Inventory. Only receiving and available pieces contribute to its on-hand total. */
export function buildRetailSackLocationWorkbook(
  report: LocationExport,
  scope: LocationScope = {},
) {
  if (report.nextOffset !== null || report.total !== report.rows.length)
    throw Error(
      "Excel export requires the complete filtered location inventory",
    );
  const s = report.summary;
  const { workbook } = buildUniversalExcelWorkbook({
    mode: "report",
    schemaVersion: UNIVERSAL_EXCEL_SCHEMA_VERSION,
    title: "Location inventory by sack",
    companyName: scope.companyName,
    filters: scope.filters,
    currencyCode: "USD",
    exportedAt: new Date(report.asOf),
    sheets: [
      {
        kind: "table",
        name: "Summary",
        columns: [
          column("status", "Stock status", 30),
          column("quantity", "Pieces", 16, "integer"),
          cost("value", "Allocated cost"),
        ],
        rows: [
          {
            status: "Receiving",
            quantity: s.receivingQuantity,
            value: s.receivingValue,
          },
          {
            status: "Available",
            quantity: s.availableQuantity,
            value: s.availableValue,
          },
          {
            status: "In transit",
            quantity: s.inTransitQuantity,
            value: s.inTransitValue,
          },
          { status: "Sold", quantity: s.soldQuantity, value: s.soldValue },
          {
            status: "Written off",
            quantity: s.discardedQuantity,
            value: s.discardedValue,
          },
        ],
        footer: {
          status: "Remaining on hand",
          quantity: s.remainingQuantity,
          value: s.remainingValue,
        },
      },
      {
        kind: "table",
        name: "Location inventory",
        columns: [
          column("reference", "Sack reference", 25),
          column("sackId", "Sack ID", 12, "integer"),
          column("code", "Sack code", 20),
          column("receivedDate", "Receipt date", 16, "date"),
          column("supplier", "Supplier", 28),
          column("supplierId", "Supplier ID", 14, "integer"),
          column("origin", "Original receiving location", 27),
          column("originId", "Original location ID", 17, "integer"),
          column("location", "Current or last location", 27),
          column("locationId", "Current or last location ID", 22, "integer"),
          column("sourceRow", "Source item row", 16, "integer"),
          column("variant", "Variant ID", 14, "integer"),
          column("name", "Item name", 33),
          column("sku", "SKU", 23),
          column("barcode", "Barcode", 25),
          column("category", "Category", 22),
          column("brand", "Brand", 20),
          column("size", "Size", 15),
          column("color", "Color", 16),
          column("status", "Stock status", 17),
          column("original", "Original item quantity", 22, "integer"),
          column("quantity", "Pieces in this status", 21, "integer"),
          column("remaining", "Pieces on hand", 17, "integer"),
          cost("unitCost", "Average unit cost"),
          cost("value", "Allocated cost of pieces"),
          cost("remainingValue", "Remaining inventory cost"),
        ],
        rows: report.rows.map((r) => ({
          reference: r.sackReference,
          sackId: r.sackId,
          code: r.sackCode,
          receivedDate: excelDocumentDate(r.receivedDate),
          supplier: scope.suppliers?.get(r.supplierId),
          supplierId: r.supplierId,
          origin: scope.locations?.get(r.originalLocationId),
          originId: r.originalLocationId,
          location: scope.locations?.get(r.locationId),
          locationId: r.locationId,
          sourceRow: r.rowNumber,
          variant: r.variantId,
          name: r.name,
          sku: r.sku,
          barcode: r.barcode,
          category: r.category,
          brand: r.brand,
          size: r.size,
          color: r.color,
          status: statuses[r.status],
          original: r.originalQuantity,
          quantity: r.quantity,
          remaining: r.remainingQuantity,
          unitCost: r.averageCost,
          value: r.value,
          remainingValue: r.remainingValue,
        })),
        footer: {
          reference: "Remaining on hand",
          remaining: s.remainingQuantity,
          remainingValue: s.remainingValue,
        },
      },
    ],
  });
  return workbook;
}
