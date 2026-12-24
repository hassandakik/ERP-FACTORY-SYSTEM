/**
 * Uploaded .xlsx files are parsed with ExcelJS (server/lib/uploadedWorkbook.ts)
 * instead of the bundled SheetJS 0.18.5 build (audit SEC-06). The import
 * routes must see exactly the rows SheetJS `sheet_to_json` gave them, so each
 * workbook here is built in-test, read both ways and compared.
 */
import ExcelJS from "exceljs";
import XLSX from "xlsx-js-style";
import { describe, expect, it } from "vitest";

import { HttpError } from "../server/lib/httpError";
import {
  excelSerialDateParts,
  readUploadedWorkbook,
  sheetRowsAsArrays,
  sheetRowsAsObjects,
} from "../server/lib/uploadedWorkbook";

async function excelJsWorkbook(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Containers");
  ws.getCell("B3").value = "Container No";
  ws.getCell("C3").value = "ETA";
  ws.getCell("D3").value = "Qty";
  ws.getCell("E3").value = "Qty";
  ws.getCell("G3").value = "Qty";
  ws.getCell("H3").value = "Notes";
  ws.getCell("B4").value = "MSKU1234567";
  ws.getCell("C4").value = new Date(Date.UTC(2026, 1, 7));
  ws.getCell("C4").numFmt = "dd/mm/yyyy";
  ws.getCell("D4").value = 12.5;
  ws.getCell("E4").value = { formula: "D4*2", result: 25 };
  ws.getCell("G4").value = true;
  ws.getCell("H4").value = { richText: [{ text: "rich " }, { text: "text", font: { bold: true } }] };
  // Row 5 is blank; row 6 has a hyperlink, a text number and a formula with a string result.
  ws.getCell("B6").value = { text: "TCNU9876543", hyperlink: "https://example.com" };
  ws.getCell("D6").value = "0042";
  ws.getCell("H6").value = { formula: 'CONCAT("a","b")', result: "ab" };
  ws.getCell("C7").value = 46043;
  ws.mergeCells("B8:D8");
  ws.getCell("B8").value = "merged";
  const second = wb.addWorksheet("Second");
  second.addRow(["Label", "Week 1", "Week 2"]);
  second.addRow(["Bales", 10, 20]);
  second.addRow([]);
  second.addRow(["Sacks", null, 5]);
  wb.addWorksheet("Empty");
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/**
 * SheetJS writes "" as an empty `t="str"` cell, which it reads back as "" and
 * ExcelJS as no cell; Excel itself does not write such cells, and every import
 * treats "" and a missing cell alike, so the fixture leaves those cells out.
 */
function sheetJsWorkbook(): Buffer {
  const ws = XLSX.utils.aoa_to_sheet([
    ["ID (do not edit)", "Product Name", null, "Product Name", "Price"],
    [1, "Shoes", null, "dup", 3.75],
    [],
    [2, "  spaced  ", "x", false, 0],
  ]);
  ws["F2"] = { t: "n", v: 45000, z: "yyyy-mm-dd" };
  ws["!ref"] = "A1:F4";
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

async function compare(buffer: Buffer) {
  for (const cellDates of [true, false]) {
    const legacy = XLSX.read(buffer, { type: "buffer", cellDates });
    const current = await readUploadedWorkbook(buffer, { cellDates });
    expect(current.SheetNames).toEqual(legacy.SheetNames);
    for (const name of legacy.SheetNames) {
      const legacySheet = legacy.Sheets[name];
      const sheet = current.sheets.get(name);
      expect(sheetRowsAsObjects(sheet, { defval: "" }), `${name} defval "" ${cellDates}`).toEqual(
        XLSX.utils.sheet_to_json(legacySheet, { defval: "" })
      );
      expect(sheetRowsAsObjects(sheet), `${name} no defval ${cellDates}`).toEqual(
        XLSX.utils.sheet_to_json(legacySheet)
      );
      expect(sheetRowsAsArrays(sheet, { defval: null }), `${name} header 1 ${cellDates}`).toEqual(
        XLSX.utils.sheet_to_json(legacySheet, { header: 1, defval: null })
      );
      expect(sheetRowsAsArrays(sheet)[0] ?? [], `${name} header row ${cellDates}`).toEqual(
        XLSX.utils.sheet_to_json<unknown[]>(legacySheet, { header: 1 })[0] ?? []
      );
    }
  }
}

describe("uploaded workbook parsing", () => {
  it("returns the rows SheetJS returned for a workbook written by ExcelJS", async () => {
    await compare(await excelJsWorkbook());
  });

  it("returns the rows SheetJS returned for a workbook written by SheetJS", async () => {
    await compare(sheetJsWorkbook());
  });

  it("keeps a __proto__ column as an own property instead of changing the row prototype", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("S").addRows([
      ["__proto__", "name"],
      ["polluted", "a"],
    ]);
    const parsed = await readUploadedWorkbook(Buffer.from(await wb.xlsx.writeBuffer()));
    const [row] = sheetRowsAsObjects(parsed.sheets.get("S"));
    expect(Object.getPrototypeOf(row)).toBe(Object.prototype);
    expect(Object.keys(row)).toEqual(["__proto__", "name"]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("refuses files that are not .xlsx workbooks", async () => {
    const csv = Buffer.from("a,b\n1,2\n");
    await expect(readUploadedWorkbook(csv)).rejects.toMatchObject({ statusCode: 400 });
    const notAWorkbook = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(64)]);
    await expect(readUploadedWorkbook(notAWorkbook)).rejects.toBeInstanceOf(HttpError);
  });

  it("refuses a workbook that unpacks beyond the size limit before parsing it", async () => {
    const buffer = await excelJsWorkbook();
    const eocd = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    const firstEntry = buffer.readUInt32LE(eocd + 16);
    buffer.writeUInt32LE(0xffffffff, firstEntry + 24);
    await expect(readUploadedWorkbook(buffer)).rejects.toMatchObject({ statusCode: 413 });
  });

  it("refuses a sheet whose used range is too tall", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("S");
    ws.getCell("A1").value = "top";
    ws.getCell("A200000").value = "bottom";
    await expect(readUploadedWorkbook(Buffer.from(await wb.xlsx.writeBuffer()))).rejects.toMatchObject({
      statusCode: 413,
    });
  });

  it("converts Excel serial day numbers like SheetJS SSF.parse_date_code", () => {
    for (const serial of [1001, 36526, 45000, 46043, 60000]) {
      const legacy = XLSX.SSF.parse_date_code(serial);
      expect(excelSerialDateParts(serial)).toEqual({ y: legacy.y, m: legacy.m, d: legacy.d });
    }
  });

  it("reads Macintosh 1904 dates, true/false and date headings, and cells Excel marks as errors", async () => {
    const wb = new ExcelJS.Workbook();
    wb.properties.date1904 = true;
    const ws = wb.addWorksheet("S");
    ws.addRow([true, false, new Date(Date.UTC(2026, 1, 7)), "Error"]);
    ws.getCell("C1").numFmt = "yyyy-mm-dd";
    ws.addRow([1, 2, null, null]);
    ws.getCell("C2").value = new Date(Date.UTC(2026, 1, 8));
    ws.getCell("C2").numFmt = "yyyy-mm-dd";
    ws.getCell("D2").value = { error: "#N/A" };
    ws.getCell("D3").value = { error: "#NULL!" };
    ws.getCell("D4").value = 7;
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    const read = async (cellDates: boolean) =>
      sheetRowsAsObjects((await readUploadedWorkbook(buffer, { cellDates })).sheets.get("S"));
    const day = new Date(Date.UTC(2026, 1, 8));
    // The empty "#NULL!" row is skipped; the serial counts days from 1904.
    expect(await read(true)).toEqual([{ TRUE: 1, FALSE: 2, "2026-02-07": day }, { Error: 7 }]);
    const [first] = await read(false);
    expect(first).toEqual({ TRUE: 1, FALSE: 2, [String(46060 - 1462)]: 46061 - 1462 });
  });

  it("answers a missing sheet with no rows", () => {
    expect(sheetRowsAsObjects(undefined)).toEqual([]);
    expect(sheetRowsAsArrays(undefined)).toEqual([]);
  });

  it("refuses a damaged directory, too many parts, too wide a sheet and a file without a workbook", async () => {
    const edited = async (change: (buffer: Buffer, end: number) => void) => {
      const buffer = await excelJsWorkbook();
      change(buffer, buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])));
      return readUploadedWorkbook(buffer);
    };
    await expect(edited((buffer, end) => buffer.writeUInt32LE(0, buffer.readUInt32LE(end + 16)))).rejects.toMatchObject(
      {
        statusCode: 400,
        message: "The .xlsx file is damaged.",
      }
    );
    await expect(edited((buffer, end) => buffer.writeUInt16LE(10_001, end + 10))).rejects.toMatchObject({
      statusCode: 413,
      message: "The workbook has too many parts.",
    });
    const wide = new ExcelJS.Workbook();
    wide.addWorksheet("S").addRow(new Array(2_001).fill("x"));
    await expect(readUploadedWorkbook(Buffer.from(await wide.xlsx.writeBuffer()))).rejects.toMatchObject({
      statusCode: 413,
      message: "A sheet has more than 100000 rows or 2000 cells in a row.",
    });
    // The first part's data is gone, but the directory is whole.
    await expect(edited((buffer) => buffer.fill(0xff, 60, 400))).rejects.toMatchObject({
      statusCode: 400,
      message: "The .xlsx file could not be read. Open it in Excel, save it as .xlsx and upload it again.",
    });
  });
});
