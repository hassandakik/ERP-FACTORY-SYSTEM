import { spreadsheetImportLimitBytes, sizeLimitLabel } from "@shared/fileSizePolicy";
import type { StockItem, StockTransferFormData } from "../stocktransferform/types";
import type { TransferInventoryItem } from "./useTransferFormDerived";
import { vouchersText } from "@/i18n/catalog/vouchers";

type Entry = StockTransferFormData["entries"][number];

export type PosTransferImportResult = {
  entries: Entry[];
  errors: string[];
};

function cleanCode(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toUpperCase();
}

function valueFor(row: Record<string, unknown>, keys: readonly string[]): unknown {
  const byHeader = new Map(
    Object.entries(row).map(([key, value]) => [key.toLowerCase().replace(/[^a-z0-9]/g, ""), value])
  );
  for (const key of keys) {
    const value = byHeader.get(key);
    if (value !== undefined && value !== null && String(value).trim() !== "") return value;
  }
  return undefined;
}

/**
 * POS imports only populate the current transfer form. They never post stock:
 * the usual Save Transfer endpoint remains responsible for authorization,
 * inventory movements, voucher creation and WhatsApp notifications.
 */
export function buildPosTransferImportEntries(
  rows: Record<string, unknown>[],
  stockItems: StockItem[],
  sourceInventory: TransferInventoryItem[],
  sourceLocationId: number,
  sourceLocationName: string
): PosTransferImportResult {
  const errors: string[] = [];
  const entries = new Map<number, Entry>();
  if (!Number.isInteger(sourceLocationId) || sourceLocationId <= 0 || !sourceLocationName) {
    return { entries: [], errors: ["Select your authorized From location before importing."] };
  }

  const itemsByCode = new Map(stockItems.filter((item) => item.code).map((item) => [cleanCode(item.code), item]));
  const inventoryByCode = new Map(
    sourceInventory.filter((item) => item.stockItemCode).map((item) => [cleanCode(item.stockItemCode), item])
  );
  const inventoryById = new Map(sourceInventory.map((item) => [item.stockItemId, item]));

  for (const [index, row] of rows.entries()) {
    const code = cleanCode(valueFor(row, ["barcode", "itemcode", "stockcode", "code", "sku"]));
    const quantityValue = valueFor(row, ["quantity", "qty"]);
    if (!code && (quantityValue === undefined || String(quantityValue).trim() === "")) continue;

    const qty = getQty(quantityValue);
    if (!code) {
      errors.push(vouchersText("vouchers.rowItemCodeBarcode", { value: String(index + 2) }));
      continue;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      errors.push(vouchersText("vouchers.rowQuantityForMust", { value: String(index + 2), code }));
      continue;
    }
    const stockItem = itemsByCode.get(code);
    const inventoryItem = getInventoryItem(inventoryByCode, code, stockItem, inventoryById);
    const itemId = stockItem?.id ?? inventoryItem?.stockItemId;
    if (!itemId) {
      errors.push(vouchersText("vouchers.rowWasNotFound", { value: String(index + 2), code }));
      continue;
    }
    const previous = entries.get(itemId);
    const totalQty = (previous ? Number(previous.quantity) : 0) + qty;
    if (!Number.isFinite(totalQty)) {
      errors.push(vouchersText("vouchers.rowQuantityForIs", { value: String(index + 2), code }));
      continue;
    }
    entries.set(itemId, {
      sourceLocationId,
      sourceLocationName,
      stockItemId: itemId,
      stockItemCode: getStockItemCode(stockItem, inventoryItem, code),
      stockItemName: stockItem?.name ?? inventoryItem?.stockItemName ?? code,
      quantity: String(totalQty),
      rate: inventoryItem?.averageRate ?? "",
    });
  }
  if (entries.size === 0 && errors.length === 0) {
    errors.push(vouchersText("vouchers.noStockItemsFound2"));
  }
  return { entries: [...entries.values()], errors };
}

export async function parsePosTransferImportFile(
  file: File,
  stockItems: StockItem[],
  sourceInventory: TransferInventoryItem[],
  sourceLocationId: number,
  sourceLocationName: string,
  role?: string | null
): Promise<PosTransferImportResult> {
  if (!/\.(xlsx|csv)$/i.test(file.name)) {
    return { entries: [], errors: [vouchersText("vouchers.uploadXlsxOrCsv")] };
  }
  if (file.size > spreadsheetImportLimitBytes(role)) {
    return {
      entries: [],
      errors: [vouchersText("vouchers.fileExceedsLimit", { limit: sizeLimitLabel(spreadsheetImportLimitBytes(role)) })],
    };
  }

  const { read, utils } = await import("@/lib/excelHelper");
  const workbook = await read(file);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) return { entries: [], errors: [vouchersText("vouchers.spreadsheetWithoutWorksheet")] };
  const rows = utils.sheet_to_json<Record<string, unknown>>(sheet);
  return buildPosTransferImportEntries(rows, stockItems, sourceInventory, sourceLocationId, sourceLocationName);
}

function getQty(quantityValue: unknown) {
  return typeof quantityValue === "number"
    ? quantityValue
    : Number(
        String(quantityValue ?? "")
          .trim()
          .replace(/,/g, "")
      );
}

function getInventoryItem(
  inventoryByCode: Map<string, TransferInventoryItem>,
  code: string,
  stockItem: StockItem | undefined,
  inventoryById: Map<number, TransferInventoryItem>
) {
  return inventoryByCode.get(code) ?? (stockItem ? inventoryById.get(stockItem.id) : undefined);
}

function getStockItemCode(
  stockItem: StockItem | undefined,
  inventoryItem: TransferInventoryItem | undefined,
  code: string
) {
  return stockItem?.code ?? inventoryItem?.stockItemCode ?? code;
}
