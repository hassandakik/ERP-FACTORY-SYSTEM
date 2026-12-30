/**
 * Spreadsheet helpers of the Retail supplier stock import dialog (split out of
 * RetailSupplierImportDialog.tsx): the downloadable template and the
 * read-and-validate step that turns an uploaded .xlsx/.csv into draft rows.
 */
import { XL } from "@shared/reportColors";
import {
  RETAIL_SUPPLIER_IMPORT_LIMIT,
  RETAIL_SUPPLIER_TEMPLATE_COLUMNS,
  parseRetailSupplierImportRows,
  type RetailSupplierImportRow,
} from "./retailSupplierImportDraft";
import { retailText } from "@/i18n/catalog/retail";

type SourceRow = { rowNumber: number; values: Record<string, unknown> };

export function localISODate() {
  const date = new Date();
  const digits = (number: number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${digits(date.getMonth() + 1)}-${digits(date.getDate())}`;
}

function spreadsheetText(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;
  if ("result" in value) return value.result;
  if ("text" in value) return value.text;
  if ("richText" in value && Array.isArray(value.richText)) {
    return value.richText.map((part: { text?: string }) => part.text ?? "").join("");
  }
  return value;
}

export async function downloadSupplierTemplate() {
  const { utils, writeFile } = await import("@/lib/excelHelper");
  const workbook = utils.book_new();
  // A blank, ready-to-fill template avoids accidentally importing example stock.
  const sheet = utils.json_to_sheet([], { header: [...RETAIL_SUPPLIER_TEMPLATE_COLUMNS] });
  const worksheet = utils.book_append_sheet(workbook, sheet, "Supplier Stock");
  worksheet.getRow(1).font = { bold: true, color: { argb: XL.white } };
  worksheet.getRow(1).height = 24;
  worksheet.getRow(1).eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.brand } };
  });
  worksheet.views = [{ state: "frozen", ySplit: 1 }];
  // Sizes can be alphanumeric or have leading zeroes.
  worksheet.getColumn(RETAIL_SUPPLIER_TEMPLATE_COLUMNS.indexOf("Size") + 1).numFmt = "@";
  worksheet.columns.forEach((column, index) => {
    column.width = index === 0 || index === 1 ? 24 : 17;
  });
  await writeFile(workbook, "retail_supplier_stock_template.xlsx");
}

/** Read the first worksheet of a supplier spreadsheet into validated draft rows; throws a user-facing message. */
export async function parseRetailSupplierSpreadsheetFile(
  file: File,
  options: { costMode?: "supplier" | "sack" } = {}
): Promise<RetailSupplierImportRow[]> {
  const { read } = await import("@/lib/excelHelper");
  const workbook = await read(await file.arrayBuffer());
  const worksheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!worksheet) throw new Error(retailText("retail.spreadsheetHasNoWorksheets"));
  const headers: string[] = [];
  const sourceRows: SourceRow[] = [];
  worksheet.eachRow((excelRow, rowNumber) => {
    if (rowNumber === 1) {
      excelRow.eachCell((cell, colNumber) => {
        headers[colNumber - 1] = String(spreadsheetText(cell.value) ?? "").trim();
      });
      return;
    }
    const values: Record<string, unknown> = {};
    excelRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const header = headers[colNumber - 1];
      if (header) values[header] = spreadsheetText(cell.value);
    });
    if (Object.values(values).some((value) => value !== null && value !== undefined && String(value).trim())) {
      sourceRows.push({ rowNumber, values });
    }
  });
  validateImportHeaders(headers, options.costMode);
  if (!sourceRows.length) throw new Error(retailText("retail.noStockRowsFound"));
  if (sourceRows.length > RETAIL_SUPPLIER_IMPORT_LIMIT) {
    throw new Error(
      retailText("retail.maximumRowsPerImport", {
        RETAIL_SUPPLIER_IMPORT_LIMIT: RETAIL_SUPPLIER_IMPORT_LIMIT.toLocaleString(),
      })
    );
  }
  // Sack cost is allocated from the confirmed receipt by the server. Never
  // use spreadsheet unit costs for this workflow, even if a value is present.
  if (options.costMode === "sack") {
    applySackCost(sourceRows);
  }
  return parseRetailSupplierImportRows(sourceRows);
}

function applySackCost(sourceRows: SourceRow[]) {
  for (const row of sourceRows) {
    for (const key of Object.keys(row.values)) {
      if (["costprice", "cost"].includes(key.toLowerCase().replace(/[ _-]+/g, ""))) delete row.values[key];
    }
    row.values["Cost Price"] = 0;
  }
}
function validateImportHeaders(headers: string[], costMode?: "supplier" | "sack") {
  const normalizedHeaders = headers.map((header) => header.toLowerCase().replace(/[ _-]+/g, ""));
  if (!normalizedHeaders.includes("category")) {
    throw new Error(retailText("retail.missingCategoryColumnDownload"));
  }
  if (!normalizedHeaders.includes("quantity") && !normalizedHeaders.includes("qty")) {
    throw new Error(retailText("retail.missingQuantityColumn"));
  }
  if (costMode !== "sack" && !normalizedHeaders.some((header) => header === "costprice" || header === "cost")) {
    throw new Error(retailText("retail.missingCostPriceColumn"));
  }
  if (!normalizedHeaders.some((header) => header === "sellingprice" || header === "price")) {
    throw new Error(retailText("retail.missingSellingPriceColumn"));
  }
}
