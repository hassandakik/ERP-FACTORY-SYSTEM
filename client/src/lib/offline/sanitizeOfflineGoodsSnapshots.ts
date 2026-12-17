/** Sanitizers for offline stock, transfer, POS and opening-stock captures. */
import {
  hasOtherParams,
  objectRecord,
  pick,
  pickEach,
  pickObject,
  type OfflineSnapshotSanitizer,
  type Row,
  type SanitizeInput,
} from "./sanitizeOfflineSnapshotShared";

export function sanitizeCombinedInventory({ parsedUrl, parsed, activeCompanyId }: SanitizeInput): string {
  if (parsedUrl.search) throw new Error("OFFLINE_COMBINED_INVENTORY_SCOPE");
  const record = objectRecord(parsed, "OFFLINE_COMBINED_INVENTORY_SCOPE");
  if (
    record.basisVersion !== "combined-inventory-atomic-v1" ||
    record.companyId !== activeCompanyId ||
    record.complete !== true ||
    !Array.isArray(record.locationIds) ||
    !Array.isArray(record.rows) ||
    record.rows.length > 5_000
  )
    throw new Error("OFFLINE_COMBINED_INVENTORY_SHAPE");
  return JSON.stringify({
    basisVersion: record.basisVersion,
    companyId: record.companyId,
    locationIds: record.locationIds,
    capturedAt: record.capturedAt,
    complete: true,
    rows: pickEach(record.rows, [
      "stockItemId",
      "stockItemCode",
      "stockItemName",
      "stockGroupId",
      "stockGroupName",
      "inHandQty",
      "otwQty",
      "totalQty",
    ]),
  });
}

export function sanitizeStockTransferList({ parsedUrl, parsed }: SanitizeInput): string {
  if (hasOtherParams(parsedUrl, ["startDate", "endDate"]) || !Array.isArray(parsed))
    throw new Error("OFFLINE_STOCK_TRANSFER_HISTORY_SCOPE");
  return JSON.stringify(
    pickEach(parsed, [
      "voucherNumber",
      "voucherDate",
      "inventoryApplied",
      "sourceLocationName",
      "destinationLocationName",
      "itemCount",
      "stockItemNames",
      "createdAt",
    ])
  );
}

/** A sanitizer for an endpoint that returns a plain list, keeping only the listed fields of each entry. */
function listSanitizer(keys: string[], error: string): OfflineSnapshotSanitizer {
  return ({ parsed }) => {
    if (!Array.isArray(parsed)) throw new Error(error);
    return JSON.stringify(pickEach(parsed, keys));
  };
}

export const sanitizeOffloadItemSearch = listSanitizer(
  ["itemName", "quantity", "rate", "lineTotal", "containerNumber", "offloadDate"],
  "OFFLINE_OFFLOAD_SEARCH_SHAPE"
);

export const sanitizePosCustomers = listSanitizer(
  ["id", "legalName", "balance", "balanceSide"],
  "OFFLINE_POS_CUSTOMERS_SHAPE"
);

export const sanitizePosPriceList = listSanitizer(
  ["stockItemId", "code", "name", "stockGroupName", "sellingPrice", "quantity"],
  "OFFLINE_POS_PRICE_LIST_SHAPE"
);

export const sanitizePosDaybook = listSanitizer(
  [
    "voucherType",
    "voucherDate",
    "optional",
    "totalAmount",
    "currency",
    "nativeZmwTotal",
    "locationId",
    "locationName",
    "createdAt",
  ],
  "OFFLINE_POS_DAYBOOK_SHAPE"
);

/** The atomic opening-stock scope, when the response carries one; a mismatched scope is rejected. */
function openingStockScope(record: Row, activeCompanyId: number | undefined): Row | null {
  const offlineScope = record.offlineScope as Row | null;
  if (
    offlineScope &&
    (offlineScope.basisVersion !== "opening-stock-atomic-v1" ||
      offlineScope.companyId !== activeCompanyId ||
      offlineScope.complete !== true ||
      typeof offlineScope.revision !== "string" ||
      !offlineScope.revision ||
      !Array.isArray(offlineScope.locationIds))
  )
    throw new Error("OFFLINE_OPENING_STOCK_SCOPE");
  return offlineScope;
}

const scopeFields = (offlineScope: Row | null) =>
  offlineScope
    ? {
        offlineScope: pick(offlineScope, [
          "basisVersion",
          "companyId",
          "locationIds",
          "capturedAt",
          "revision",
          "complete",
        ]),
      }
    : {};

/** Each opening-stock entry keeps its listed fields plus its opening and closing quantities. */
const withQuantities = (values: unknown[], keys: string[]) =>
  values.map((value) =>
    value && typeof value === "object"
      ? {
          ...pick(value as Row, keys),
          opening: pickObject((value as Row).opening, ["quantity"]),
          closing: pickObject((value as Row).closing, ["quantity"]),
        }
      : value
  );

export function sanitizeOpeningStockSummary({ parsed, activeCompanyId }: SanitizeInput): string {
  const record = objectRecord(parsed, "OFFLINE_OPENING_STOCK_SUMMARY_SHAPE");
  if (!Array.isArray(record.stockGroups)) throw new Error("OFFLINE_OPENING_STOCK_GROUPS");
  const offlineScope = openingStockScope(record, activeCompanyId);
  return JSON.stringify({
    stockGroups: withQuantities(record.stockGroups, ["id", "code", "name", "itemCount"]),
    filters: pickObject(record.filters, ["locationId"]),
    ...scopeFields(offlineScope),
  });
}

export function sanitizeOpeningStockDetail({ parsed, activeCompanyId }: SanitizeInput): string {
  const record = objectRecord(parsed, "OFFLINE_OPENING_STOCK_DETAIL_SHAPE");
  if (!Array.isArray(record.items)) throw new Error("OFFLINE_OPENING_STOCK_ITEMS");
  const offlineScope = openingStockScope(record, activeCompanyId);
  return JSON.stringify({
    stockGroup: pickObject(record.stockGroup, ["id", "code", "name"]),
    items: withQuantities(record.items, ["id", "code", "name", "uom"]),
    ...scopeFields(offlineScope),
  });
}
