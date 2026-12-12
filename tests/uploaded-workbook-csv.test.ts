/**
 * CSV uploads are read by server/lib/uploadedCsv.ts. The import routes used to
 * get CSV rows from SheetJS `XLSX.read` + `sheet_to_json`, so representative
 * CSV text is read both ways here and compared; the deliberate differences
 * (UTF-8 text, SheetJS's loose date guesses, formulas) are asserted separately.
 */
import XLSX from "xlsx-js-style";
import { describe, expect, it } from "vitest";

import {
  LEGACY_XLS_MESSAGE,
  readUploadedWorkbook,
  sheetRowsAsArrays,
  sheetRowsAsObjects,
  uploadedSpreadsheetKind,
} from "../server/lib/uploadedWorkbook";

const CSV_FILE = { originalname: "upload.csv", mimetype: "text/csv" };

/** SheetJS builds CSV dates in local time; the new reader uses UTC midnights like the .xlsx path. */
function asUtc(value: unknown): unknown {
  if (value instanceof Date) {
    return new Date(
      Date.UTC(value.getFullYear(), value.getMonth(), value.getDate(), value.getHours(), value.getMinutes())
    );
  }
  if (Array.isArray(value)) return value.map(asUtc);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, asUtc(inner)]));
  }
  return value;
}

async function compare(text: string) {
  const buffer = Buffer.from(text, "utf8");
  for (const cellDates of [true, false]) {
    const legacy = XLSX.read(buffer, { type: "buffer", cellDates });
    const legacySheet = legacy.Sheets[legacy.SheetNames[0]];
    const current = await readUploadedWorkbook(buffer, { cellDates, file: CSV_FILE });
    expect(current.SheetNames).toEqual(legacy.SheetNames);
    const sheet = current.sheets.get(current.SheetNames[0]);
    expect(sheetRowsAsObjects(sheet, { defval: "" }), `defval "" ${cellDates}`).toEqual(
      asUtc(XLSX.utils.sheet_to_json(legacySheet, { defval: "" }))
    );
    expect(sheetRowsAsObjects(sheet), `no defval ${cellDates}`).toEqual(asUtc(XLSX.utils.sheet_to_json(legacySheet)));
    expect(sheetRowsAsArrays(sheet, { defval: null }), `header 1 ${cellDates}`).toEqual(
      asUtc(XLSX.utils.sheet_to_json(legacySheet, { header: 1, defval: null }))
    );
    expect(sheetRowsAsArrays(sheet), `header 1 no defval ${cellDates}`).toEqual(
      asUtc(XLSX.utils.sheet_to_json(legacySheet, { header: 1 }))
    );
    const rowNumbers = sheetRowsAsObjects(sheet).map((row) => (row as { __rowNum__?: number }).__rowNum__);
    const legacyRowNumbers = XLSX.utils
      .sheet_to_json(legacySheet)
      .map((row) => (row as { __rowNum__?: number }).__rowNum__);
    expect(rowNumbers).toEqual(legacyRowNumbers);
  }
}

describe("uploaded CSV parsing", () => {
  it("returns the rows SheetJS returned for quoted fields, BOM, blanks, numbers and duplicate headers", async () => {
    await compare(
      "﻿Name,Qty,Qty,,Date,Flag,Code,Note\r\n" +
        '"Smith, J",12.5,3,x,2026-02-07,TRUE,0042,"multi\nline"\r\n' +
        ",,,,,,,\r\n" +
        '"""quoted""",1e3,-4,,02/13/2026,FALSE,(5), spaced \r\n' +
        "\r\n" +
        'B,"12",1,234,2/7/26,false,12.50%,$1,234.50\r\n' +
        'C,"1,234",.5,1.,7-Feb-2026,True,+5,2026/02/07 10:30\r\n' +
        "D,-0,1E-2,13/02/2026,Feb 7 2026,TRUE ,N/A,#N/A\n" +
        'E,"",,last'
    );
  });

  it("matches SheetJS for semicolon and tab delimiters, leading blank lines and ragged rows", async () => {
    await compare("a;b;c\n1;2.5;3\n");
    await compare("a\tb\n1\t2\n");
    await compare("\n\nid,name\n1,x\n");
    await compare("a\n1,,,\n2,3\n");
    await compare("a,a,a_1,a\n1,2,3,4\n");
  });

  it("keeps the differences from SheetJS that protect the data", async () => {
    const text = 'name,code,ratio,formula,amount\nعربي café,0x1F,1-2,=1+1,"2,5"\n';
    const parsed = await readUploadedWorkbook(Buffer.from(text, "utf8"), { cellDates: true, file: CSV_FILE });
    // SheetJS: mojibake, 31, 2 Jan 2001, an empty formula cell and 25.
    expect(sheetRowsAsObjects(parsed.sheets.get("Sheet1"))).toEqual([
      { name: "عربي café", code: "0x1F", ratio: "1-2", formula: "=1+1", amount: "2,5" },
    ]);
    const latin1 = Buffer.from("name\ncafé\n", "latin1");
    const fallback = await readUploadedWorkbook(latin1, { file: CSV_FILE });
    expect(sheetRowsAsObjects(fallback.sheets.get("Sheet1"))).toEqual([{ name: "café" }]);
  });

  it("keeps a __proto__ column as an own property", async () => {
    const parsed = await readUploadedWorkbook(Buffer.from("__proto__,name\npolluted,a\n"), { file: CSV_FILE });
    const [row] = sheetRowsAsObjects(parsed.sheets.get("Sheet1"));
    expect(Object.getPrototypeOf(row)).toBe(Object.prototype);
    expect(Object.keys(row)).toEqual(["__proto__", "name"]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("refuses a CSV past the row or cell limits with 413", async () => {
    const tall = Buffer.from("a\n" + "1\n".repeat(100_001));
    await expect(readUploadedWorkbook(tall, { file: CSV_FILE })).rejects.toMatchObject({ statusCode: 413 });
    const wide = Buffer.from(",".repeat(2_000) + "\n");
    await expect(readUploadedWorkbook(wide, { file: CSV_FILE })).rejects.toMatchObject({ statusCode: 413 });
  });

  it("detects the file kind from content first, then name or type, and refuses legacy .xls", async () => {
    const ole = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(64)]);
    const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
    expect(uploadedSpreadsheetKind(zip, { originalname: "misnamed.csv", mimetype: "text/csv" })).toBe("xlsx");
    expect(uploadedSpreadsheetKind(ole, CSV_FILE)).toBe("xls");
    expect(uploadedSpreadsheetKind(Buffer.from("a,b"), { originalname: "x.xls", mimetype: "" })).toBe("xls");
    expect(uploadedSpreadsheetKind(Buffer.from("a,b"), { originalname: "x", mimetype: "text/csv" })).toBe("csv");
    expect(
      uploadedSpreadsheetKind(Buffer.from("a,b"), { originalname: "x.CSV", mimetype: "application/vnd.ms-excel" })
    ).toBe("csv");
    expect(uploadedSpreadsheetKind(Buffer.from("a,b"))).toBe("unknown");
    await expect(readUploadedWorkbook(ole, { file: { originalname: "old.xls" } })).rejects.toMatchObject({
      statusCode: 400,
      message: LEGACY_XLS_MESSAGE,
    });
    await expect(readUploadedWorkbook(Buffer.from("a,b\n1,2\n"))).rejects.toMatchObject({ statusCode: 400 });
  });
});
