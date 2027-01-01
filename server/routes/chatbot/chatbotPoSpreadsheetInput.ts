// Extracted from ./chatbotPoParseHelpers.ts: reads the uploaded purchase-order
// file (PDF text, CSV or workbook rows) and maps its standard columns to the
// header, charges and preview lines of POST /api/chatbot/parse-po-file.
import { businessToday } from "../../lib/dateUtils";
import { getErrorMessage } from "../../lib/httpHandlers";
import { type ExtractedPurchaseOrder } from "../../chatService";
import { readExcel, sheetToJson } from "../../excelHelper";
import { moneyString } from "../../lib/money";
import {
  amountOrZero,
  tryMatchItem,
  type PoCatalogue,
  type PoCharges,
  type PreviewLine,
  type SpreadsheetRow,
} from "./chatbotPoParseHelpers";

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
  const importDate = importDateRaw || businessToday();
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
