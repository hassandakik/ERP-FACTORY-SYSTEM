/**
 * Types for the DataToolsTab page.
 *
 * Extracted from DataToolsTab.tsx during the Phase 4 god-file split.
 */

export interface SilentImportRow {
  rawCode: string;
  rawName: string;
  stockItemId: number | null;
  stockItemName: string;
  currentQty: number;
  change: number;
  newQty: number;
  rate: number;
  status: "ok" | "not_found" | "to_zero";
}

export interface MergePreviewResult {
  keptItem: { id: number; code: string; name: string; uom: string };
  duplicateItem: { id: number; code: string; name: string; uom: string };
  uomMismatch: boolean;
  inventoryImpact: Array<{
    locationId: number;
    locationName: string;
    keptQty: number;
    keptValue: number;
    keptRate: number;
    dupQty: number;
    dupValue: number;
    dupRate: number;
    combinedQty: number;
    combinedValue: number;
    combinedRate: number;
    action: "combine" | "reassign" | "no_change";
  }>;
  totalValueBefore: number;
  totalValueAfter: number;
  warnings: string[];
}

export type BulkMergePairRow = {
  oldCode: string;
  keepCode: string;
};

export type BulkMergeResult = {
  oldCode: string;
  keepCode: string;
  status: "success" | "skipped" | "error";
  reason?: string;
  keptItemName?: string;
  oldItemName?: string;
};

export interface MergeLogEntry {
  id: number | null;
  keptItemId: number;
  keptItemCode: string;
  keptItemName: string;
  mergedItemId: number;
  mergedItemCode: string;
  mergedItemName: string;
  mergedAt: string;
  notes: string | null;
  source?: "historical";
}

/** A location row from /api/locations, as the data tools read it. */
export type DataToolsLocation = { id: number; name: string; [key: string]: unknown };

/** A row from /api/stock-items/light, as the data tools read it. */
export type DataToolsStockItem = { id: number; code: string; name: string; [key: string]: unknown };

/** A row from /api/inventory-by-location/:id. */
export type LocationInventoryRow = {
  stockItemId: number;
  stockItemName: string;
  stockItemCode: string;
  quantity: string;
};

/** One editable line of the silent production / consumption manual entry. */
export type SilentProdItemRow = {
  stockItemId: string;
  stockItemName: string;
  quantity: string;
  rate: string;
  currentQty: number;
};

export type SilentProdType = "Production" | "Consumption";

/** One parsed line from /api/inventory/silent-transfer/parse. */
export type SilentTransferItem = {
  rowNum: number;
  barcode: string;
  stockItemId: number;
  stockItemName: string;
  uom: string;
  quantity: number;
  currentStock: number;
  averageRate: number;
  afterTransfer: number;
};

export type SilentTransferWarnItem = SilentTransferItem & { warnReason: string };

export type SilentTransferErrorLine = { rowNum: number; barcode: string; reason: string };

export type SilentTransferStep = "setup" | "validation" | "done";

/** One validated row of the stock import file. */
export type StockImportRow = {
  Item_barcode: string;
  stockGroupCode?: string;
  quantity: string;
  rate: string;
  value: string;
};
