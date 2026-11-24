// Extracted from ./registerChatbotPoParseRoutes.ts: builds the purchase-order
// preview returned by POST /api/chatbot/parse-po-file (file reading, column
// mapping, catalogue matching and the preview payload).
import type Decimal from "decimal.js";
import { getErrorMessage } from "../lib/httpHandlers";
import { storage } from "../storage";
import { type ExtractedPurchaseOrder } from "../chatService";
import { readExcel, sheetToJson } from "../excelHelper";
import { supplierService } from "./suppliers/supplierService";
import { MoneyDecimal, moneyString, parseMoneyInput } from "../lib/money";
import { emptyBody, emptyQuery, type RequestSchemas } from "../lib/validateRequest";

/** Multipart upload: the only form part is the file (req.file), so no text fields. */
export const parsePoFileInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

/** An amount read the way parseFloat read it, 0 when it does not parse (the old `|| 0`). */
export function amountOrZero(value: unknown): Decimal {
  return parseMoneyInput(value) ?? new MoneyDecimal(0);
}

/** Exact sum of preview line totals. */
function sumLineTotals(lines: Array<{ lineTotal: string }>): Decimal {
  return lines.reduce((sum, line) => sum.plus(amountOrZero(line.lineTotal)), new MoneyDecimal(0));
}

type SpreadsheetRow = Record<string, unknown>;

/** The company's suppliers and stock items that uploaded lines are matched against. */
export interface PoCatalogue {
  companyId: number;
  allSuppliers: Awaited<ReturnType<typeof supplierService.list>>;
  allStockItems: Awaited<ReturnType<typeof storage.getAllStockItems>>;
}

export async function loadPoCatalogue(companyId: number): Promise<PoCatalogue> {
  const allSuppliers = await supplierService.list(companyId, "", true);
  const allStockItems = await storage.getAllStockItems(companyId);
  return { companyId, allSuppliers, allStockItems };
}

interface PreviewLine {
  rawName: string;
  rawCode: string;
  stockItemId: number | null;
  stockItemName: string;
  qty: string;
  rate: string;
  lineTotal: string;
}

interface PoCharges {
  freight: number;
  surcharge: number;
  fumigation: number;
  documentCharges: number;
  discount: number;
  otherCharges: number;
}

/** Header fields of the preview, already defaulted. */
interface PoPreviewHeader {
  poNumber: string;
  containerNumber: string;
  importDate: string;
  currency: string;
  supplierCode: string;
  supplierName: string;
}

// ── Catalogue matching ─────────────────────────────────────────────────────
function tryMatchSupplier({ allSuppliers }: PoCatalogue, raw: string): { id: number; name: string } | null {
  if (!raw) return null;
  const lo = raw.toLowerCase();
  const byCode = allSuppliers.find((s) => s.code?.toLowerCase() === lo);
  if (byCode) return { id: byCode.id, name: byCode.legalName };
  const byName = allSuppliers.find(
    (s) => s.legalName.toLowerCase().includes(lo) || lo.includes(s.legalName.toLowerCase())
  );
  return byName ? { id: byName.id, name: byName.legalName } : null;
}

async function tryMatchItem(
  { companyId, allStockItems }: PoCatalogue,
  code: string,
  name: string
): Promise<{ id: number; name: string } | null> {
  if (code) {
    const si = await storage.getStockItemByCodeOrAlias(code, companyId);
    if (si) return { id: si.id, name: si.name };
  }
  if (name) {
    const lo = name.toLowerCase();
    const si = allStockItems.find((s) => s.name.toLowerCase() === lo || s.code?.toLowerCase() === lo);
    if (si) return { id: si.id, name: si.name };
  }
  return null;
}

// ── Preview payload ────────────────────────────────────────────────────────
function poChargesNet(charges: PoCharges): Decimal {
  return amountOrZero(charges.freight)
    .plus(amountOrZero(charges.surcharge))
    .plus(amountOrZero(charges.fumigation))
    .plus(amountOrZero(charges.documentCharges))
    .minus(amountOrZero(charges.discount))
    .plus(amountOrZero(charges.otherCharges));
}

export function poPreviewPayload(
  catalogue: PoCatalogue,
  header: PoPreviewHeader,
  lines: PreviewLine[],
  charges: PoCharges
) {
  const { supplierCode, supplierName } = header;
  const supplier = tryMatchSupplier(catalogue, supplierCode) || tryMatchSupplier(catalogue, supplierName);
  const itemsTotal = sumLineTotals(lines);
  const unresolvedItems = lines
    .map((l, i) => (l.stockItemId ? null : { index: i, rawName: l.rawName, rawCode: l.rawCode }))
    .filter(Boolean);
  return {
    poNumber: header.poNumber,
    containerNumber: header.containerNumber,
    importDate: header.importDate,
    currency: header.currency,
    supplierId: supplier?.id ?? null,
    supplierName: supplier?.name ?? (supplierCode || supplierName || ""),
    supplierRaw: supplierCode || supplierName || "",
    lines,
    charges,
    itemsTotal: moneyString(itemsTotal),
    grandTotal: moneyString(itemsTotal.plus(poChargesNet(charges))),
    unresolvedSupplier: !supplier,
    unresolvedItems,
    allSuppliers: catalogue.allSuppliers.map((s) => ({ id: s.id, name: s.legalName, code: s.code || "" })),
    allStockItems: catalogue.allStockItems.map((s) => ({ id: s.id, name: s.name, code: s.code || "" })),
  };
}

// Preview lines for AI-extracted items, matched one by one; non-positive
// quantities are skipped.
async function extractedPreviewLines(
  catalogue: PoCatalogue,
  items: ExtractedPurchaseOrder["items"]
): Promise<PreviewLine[]> {
  const lines = [];
  for (const item of items) {
    if (item.quantity <= 0) continue;
    const matched = await tryMatchItem(catalogue, item.code || "", item.name || "");
    lines.push(extractedPreviewLine(item, matched));
  }
  return lines;
}

function extractedPreviewLine(
  item: ExtractedPurchaseOrder["items"][number],
  matched: { id: number; name: string } | null
): PreviewLine {
  return {
    rawName: item.name || item.code || "Unknown",
    rawCode: item.code || "",
    stockItemId: matched?.id ?? null,
    stockItemName: matched?.name ?? "",
    qty: item.quantity.toString(),
    rate: moneyString(item.rate || 0),
    lineTotal: moneyString(amountOrZero(item.quantity).times(amountOrZero(item.rate || 0))),
  };
}

export async function previewFromExtraction(catalogue: PoCatalogue, extracted: ExtractedPurchaseOrder) {
  const lines = await extractedPreviewLines(catalogue, extracted.items);
  return poPreviewPayload(
    catalogue,
    {
      poNumber: extracted.poNumber || "",
      containerNumber: extracted.containerNumber || "",
      importDate: extracted.importDate || new Date().toISOString().split("T")[0],
      currency: extracted.currency || "USD",
      supplierCode: extracted.supplierCode,
      supplierName: extracted.supplierName,
    },
    lines,
    {
      freight: extracted.freight,
      surcharge: extracted.surcharge,
      fumigation: extracted.fumigation,
      documentCharges: extracted.documentCharges,
      discount: extracted.discount,
      otherCharges: extracted.otherCharges,
    }
  );
}

// ── File reading ───────────────────────────────────────────────────────────
export async function readPdfText(buffer: Buffer): Promise<string> {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const parsed = await parser.getText();
    return parsed.text;
  } finally {
    await parser.destroy();
  }
}

function readCsvRows(buffer: Buffer): { rows: SpreadsheetRow[] } | { message: string } {
  const rows: SpreadsheetRow[] = [];
  const text = buffer.toString("utf-8");
  const csvLines = text.split(/\r?\n/).filter((l) => l.trim());
  if (csvLines.length < 2) return { message: "CSV file has no data rows" };
  const headers = csvLines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
  for (let i = 1; i < csvLines.length; i++) {
    const vals = csvLines[i].split(",").map((v) => v.trim().replace(/^"|"$/g, ""));
    if (vals.every((v) => !v)) continue;
    const row: SpreadsheetRow = {};
    headers.forEach((h, idx) => {
      row[h] = vals[idx] ?? "";
    });
    rows.push(row);
  }
  return { rows };
}

// Excel (.xlsx, .xls, .ods, etc.): the first sheet's rows.
async function readWorkbookRows(buffer: Buffer): Promise<{ rows: SpreadsheetRow[] } | { message: string }> {
  let wb;
  try {
    wb = await readExcel(buffer);
  } catch (xlErr: unknown) {
    return { message: `Could not read file: ${getErrorMessage(xlErr)}` };
  }
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return { message: "Excel file is empty" };
  return { rows: sheetToJson(wb.Sheets[sheetName]) as SpreadsheetRow[] };
}

/** Rows of an uploaded CSV or workbook, or the 400 message when it cannot be read. */
export async function readSpreadsheetRows(
  buffer: Buffer,
  fileExt: string | undefined
): Promise<{ rows: SpreadsheetRow[] } | { message: string }> {
  if (fileExt === "csv") return readCsvRows(buffer);
  return readWorkbookRows(buffer);
}

// ── Column mapping (Excel/CSV) ─────────────────────────────────────────────
// Flexible column lookup: the first of the keys present with a non-empty
// value, matched ignoring case, spaces and underscores.
function col(row: SpreadsheetRow, ...keys: string[]): string {
  for (const key of keys) {
    const norm = key.toLowerCase().replace(/[\s_]+/g, "");
    const found = Object.keys(row).find((k) => k.toLowerCase().replace(/[\s_]+/g, "") === norm);
    if (found !== undefined && row[found] != null && row[found] !== "") return String(row[found]).trim();
  }
  return "";
}

/** Header-level fields read from the first row's columns. */
export function readPoColumnHeader(first: SpreadsheetRow) {
  const poNumber = col(
    first,
    "PO_Number",
    "PONumber",
    "PO Number",
    "PO#",
    "po_number",
    "PONo",
    "PO No",
    "Invoice Number",
    "InvoiceNumber"
  );
  const containerNumber = col(
    first,
    "Container_Number",
    "ContainerNumber",
    "Container Number",
    "Container",
    "CONT",
    "Container#",
    "Shipment"
  );
  const supplierCode = col(first, "Supplier_Code", "SupplierCode", "Supplier Code", "Vendor Code", "VendorCode");
  const supplierName = col(first, "Supplier_Name", "SupplierName", "Supplier", "Vendor", "Vendor Name", "From");
  const currency = col(first, "Currency", "currency") || "USD";
  const importDateRaw = col(
    first,
    "Import_Date",
    "ImportDate",
    "Import Date",
    "Date",
    "PO_Date",
    "PODate",
    "Invoice Date",
    "Invoice_Date"
  );
  const importDate = importDateRaw || new Date().toISOString().split("T")[0];
  return { poNumber, containerNumber, supplierCode, supplierName, currency, importDateRaw, importDate };
}

/** Charges read from the first row's columns. */
export function readPoColumnCharges(first: SpreadsheetRow): PoCharges {
  const freight = amountOrZero(col(first, "Freight", "freight")).toNumber();
  const surcharge = amountOrZero(col(first, "Surcharge", "surcharge")).toNumber();
  const fumigation = amountOrZero(col(first, "Fumigation", "fumigation")).toNumber();
  const documentCharges = amountOrZero(
    col(first, "Document_Charges", "DocumentCharges", "Doc Charges", "DocCharges", "Document Charges")
  ).toNumber();
  const discount = amountOrZero(col(first, "Discount", "discount")).toNumber();
  const otherCharges = amountOrZero(col(first, "Other_Charges", "OtherCharges", "Other Charges")).toNumber();
  return { freight, surcharge, fumigation, documentCharges, discount, otherCharges };
}

function readPoColumnLine(row: SpreadsheetRow) {
  const itemCode = col(
    row,
    "Item_Barcode",
    "ItemBarcode",
    "Barcode",
    "barcode",
    "Item_Code",
    "ItemCode",
    "Code",
    "SKU",
    "Item Code",
    "Barcode/Code"
  );
  const itemName = col(row, "Item_Name", "ItemName", "Name", "Description", "Item", "Product", "Item Description");
  // A quantity that does not parse is skipped like a zero one; it used to
  // pass the "<= 0" check as NaN.
  const qty = amountOrZero(col(row, "Quantity", "Qty", "quantity", "qty", "Units", "units"));
  const rate = amountOrZero(
    col(row, "Rate", "Price", "Unit_Price", "UnitPrice", "Unit Price", "rate", "price", "Unit Cost")
  );
  return { itemCode, itemName, qty, rate };
}

// Preview lines from the standard item columns, matched one row at a time.
// Rows without a name or code, or with no positive quantity, are skipped.
export async function mapColumnLines(catalogue: PoCatalogue, rows: SpreadsheetRow[]): Promise<PreviewLine[]> {
  const mappedLines = [];
  for (const row of rows) {
    const { itemCode, itemName, qty, rate } = readPoColumnLine(row);
    if ((!itemName && !itemCode) || qty.lessThanOrEqualTo(0)) continue;
    const matched = await tryMatchItem(catalogue, itemCode, itemName);
    mappedLines.push({
      rawName: itemName || itemCode,
      rawCode: itemCode || "",
      stockItemId: matched?.id ?? null,
      stockItemName: matched?.name ?? "",
      qty: qty.toString(),
      rate: moneyString(rate),
      lineTotal: moneyString(qty.times(rate)),
    });
  }
  return mappedLines;
}

/** Rows flattened to "key: value | ..." text for AI extraction. */
export function flattenRowsForExtraction(rows: SpreadsheetRow[]): string {
  return rows
    .map((r) =>
      Object.entries(r)
        .map(([k, v]) => `${k}: ${v}`)
        .join(" | ")
    )
    .join("\n");
}

/** Fills header fields the AI left empty with those the columns did provide. */
export function mergeColumnHeader(
  extracted: ExtractedPurchaseOrder,
  header: ReturnType<typeof readPoColumnHeader>
): void {
  const { poNumber, containerNumber, supplierName, supplierCode, importDateRaw } = header;
  fillIfEmpty(extracted, "poNumber", poNumber);
  fillIfEmpty(extracted, "containerNumber", containerNumber);
  fillIfEmpty(extracted, "supplierName", supplierName);
  fillIfEmpty(extracted, "supplierCode", supplierCode);
  fillIfEmpty(extracted, "importDate", importDateRaw);
}

function fillIfEmpty(
  extracted: ExtractedPurchaseOrder,
  field: "poNumber" | "containerNumber" | "supplierName" | "supplierCode" | "importDate",
  value: string
): void {
  if (!extracted[field] && value) extracted[field] = value;
}
