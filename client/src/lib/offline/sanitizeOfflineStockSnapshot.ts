import { offlineError } from "./offlineError";
import { OFFLINE_API } from "@/lib/api/offlineEndpoints";
import {
  hasUnexpectedParams,
  isCompleteCapture,
  isObjectValue,
  isPlainObject,
  pick,
  pickEach,
  pickObject,
  requirePlainObject,
  type Row,
  type SnapshotSanitizeInput,
  type SnapshotSanitizer,
} from "./offlineSnapshotSanitizeShared";

function sanitizeCombinedInventory({ parsedUrl, parsed, activeCompanyId }: SnapshotSanitizeInput): string {
  if (parsedUrl.search || !isPlainObject(parsed)) throw offlineError("OFFLINE_COMBINED_INVENTORY_SCOPE");
  const record = parsed;
  if (
    !isCompleteCapture(record, "combined-inventory-atomic-v1", activeCompanyId) ||
    !Array.isArray(record.locationIds) ||
    !Array.isArray(record.rows) ||
    record.rows.length > 5_000
  )
    throw offlineError("OFFLINE_COMBINED_INVENTORY_SHAPE");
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

function sanitizeStockTransfers({ parsedUrl, parsed }: SnapshotSanitizeInput): string {
  if (hasUnexpectedParams(parsedUrl, ["startDate", "endDate"]) || !Array.isArray(parsed))
    throw offlineError("OFFLINE_STOCK_TRANSFER_HISTORY_SCOPE");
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

const ITEM_MARKET_PARAMS = ["startDate", "endDate", "search", "stockGroupNames", "companyIds"];
const ITEM_MARKET_METRICS = ["itemCount", "importedQty", "soldQty", "revenue", "profit", "marginPct"];
const ITEM_MARKET_ROW_FIELDS = [
  "companyId",
  "companyCode",
  "companyName",
  "code",
  "name",
  "stockGroupName",
  "importCount",
  "importedQty",
  "soldQty",
  "revenue",
  "profit",
  "avgSellingPrice",
  "profitPerUnit",
  "marginPct",
  "marketStatus",
];

/** The market analysis must be requested for, and only contain, the active company. */
function itemMarketRecord({ parsedUrl, parsed, activeCompanyId }: SnapshotSanitizeInput): Row {
  const companyValues = parsedUrl.searchParams.getAll("companyIds");
  if (
    !Number.isSafeInteger(activeCompanyId) ||
    companyValues.length !== 1 ||
    companyValues[0] !== String(activeCompanyId)
  )
    throw offlineError("OFFLINE_ITEM_MARKET_COMPANY_SCOPE");
  if (hasUnexpectedParams(parsedUrl, ITEM_MARKET_PARAMS) || !isPlainObject(parsed))
    throw offlineError("OFFLINE_ITEM_MARKET_SHAPE");
  return parsed;
}

function sanitizeItemMarket(input: SnapshotSanitizeInput): string {
  const record = itemMarketRecord(input);
  if (!Array.isArray(record.rows) || !Array.isArray(record.companySummaries) || !isObjectValue(record.summary))
    throw offlineError("OFFLINE_ITEM_MARKET_ROWS");
  const scoped = (value: unknown) => isObjectValue(value) && (value as Row).companyId === input.activeCompanyId;
  if (!record.rows.every(scoped) || !record.companySummaries.every(scoped))
    throw offlineError("OFFLINE_ITEM_MARKET_RESPONSE_SCOPE");
  return JSON.stringify({
    rows: record.rows.map((value) => pick(value as Row, ITEM_MARKET_ROW_FIELDS)),
    companySummaries: record.companySummaries.map((value) =>
      pick(value as Row, ["companyId", "companyCode", "companyName", ...ITEM_MARKET_METRICS])
    ),
    summary: pick(record.summary as Row, ITEM_MARKET_METRICS),
  });
}

/** A plain list response; each object row keeps only the named fields. */
const listSanitizer =
  (code: string, keys: readonly string[]): SnapshotSanitizer =>
  ({ parsed }) => {
    if (!Array.isArray(parsed)) throw new Error(code);
    return JSON.stringify(pickEach(parsed, keys));
  };

const OPENING_STOCK_SCOPE_FIELDS = ["basisVersion", "companyId", "locationIds", "capturedAt", "revision", "complete"];

/** The optional atomic-capture scope; a present scope must be the active company's complete revision. */
function openingStockScope(record: Row, activeCompanyId: number | undefined): Row | null {
  const offlineScope = record.offlineScope as Row | null;
  if (
    offlineScope &&
    (!isCompleteCapture(offlineScope, "opening-stock-atomic-v1", activeCompanyId) ||
      typeof offlineScope.revision !== "string" ||
      !offlineScope.revision ||
      !Array.isArray(offlineScope.locationIds))
  )
    throw offlineError("OFFLINE_OPENING_STOCK_SCOPE");
  return offlineScope;
}

const scopeField = (offlineScope: Row | null) =>
  offlineScope ? { offlineScope: pick(offlineScope, OPENING_STOCK_SCOPE_FIELDS) } : {};

/** Object rows keep the named fields plus their opening and closing quantities. */
const pickWithQuantities = (values: unknown[], keys: readonly string[]) =>
  values.map((value) =>
    isObjectValue(value)
      ? {
          ...pick(value as Row, keys),
          opening: pickObject((value as Row).opening, ["quantity"]),
          closing: pickObject((value as Row).closing, ["quantity"]),
        }
      : value
  );

function sanitizeOpeningStockSummary({ parsed, activeCompanyId }: SnapshotSanitizeInput): string {
  const record = requirePlainObject(parsed, "OFFLINE_OPENING_STOCK_SUMMARY_SHAPE");
  if (!Array.isArray(record.stockGroups)) throw offlineError("OFFLINE_OPENING_STOCK_GROUPS");
  const offlineScope = openingStockScope(record, activeCompanyId);
  return JSON.stringify({
    stockGroups: pickWithQuantities(record.stockGroups, ["id", "code", "name", "itemCount"]),
    filters: pickObject(record.filters, ["locationId"]),
    ...scopeField(offlineScope),
  });
}

function sanitizeOpeningStockItems({ parsed, activeCompanyId }: SnapshotSanitizeInput): string {
  const record = requirePlainObject(parsed, "OFFLINE_OPENING_STOCK_DETAIL_SHAPE");
  if (!Array.isArray(record.items)) throw offlineError("OFFLINE_OPENING_STOCK_ITEMS");
  const offlineScope = openingStockScope(record, activeCompanyId);
  return JSON.stringify({
    stockGroup: pickObject(record.stockGroup, ["id", "code", "name"]),
    items: pickWithQuantities(record.items, ["id", "code", "name", "uom"]),
    ...scopeField(offlineScope),
  });
}

/** Inventory, transfer, market, POS and opening-stock sanitizers, by exact path. */
export const stockSnapshotSanitizers: ReadonlyArray<readonly [string, SnapshotSanitizer]> = [
  [OFFLINE_API.reports.combinedInventory, sanitizeCombinedInventory],
  [OFFLINE_API.stockTransfers, sanitizeStockTransfers],
  [OFFLINE_API.itemMarket, sanitizeItemMarket],
  [
    OFFLINE_API.offloadSearch,
    listSanitizer("OFFLINE_OFFLOAD_SEARCH_SHAPE", [
      "itemName",
      "quantity",
      "rate",
      "lineTotal",
      "containerNumber",
      "offloadDate",
    ]),
  ],
  [
    OFFLINE_API.pos.customers,
    listSanitizer("OFFLINE_POS_CUSTOMERS_SHAPE", ["id", "legalName", "balance", "balanceSide"]),
  ],
  [
    OFFLINE_API.pos.priceList,
    listSanitizer("OFFLINE_POS_PRICE_LIST_SHAPE", [
      "stockItemId",
      "code",
      "name",
      "stockGroupName",
      "sellingPrice",
      "quantity",
    ]),
  ],
  [
    OFFLINE_API.vouchers,
    listSanitizer("OFFLINE_POS_DAYBOOK_SHAPE", [
      "voucherType",
      "voucherDate",
      "optional",
      "totalAmount",
      "currency",
      "nativeZmwTotal",
      "locationId",
      "locationName",
      "createdAt",
    ]),
  ],
  [OFFLINE_API.openingStockSummary, sanitizeOpeningStockSummary],
];

/** Opening-stock group detail, matched by pattern. */
export const stockSnapshotPatternSanitizers: ReadonlyArray<readonly [RegExp, SnapshotSanitizer]> = [
  [/^\/api\/reports\/opening-stock-summary\/\d+\/items$/, sanitizeOpeningStockItems],
];
