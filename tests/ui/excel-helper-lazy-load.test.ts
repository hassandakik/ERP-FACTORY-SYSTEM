import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { utils as sheetUtils } from "@/lib/excelHelperPlainCellValue";

const ROOT = process.cwd();
const CLIENT_SRC = resolve(ROOT, "client/src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

// A value import is any import that is not `import type` (type-only imports
// are erased and load nothing).
const STATIC_VALUE_IMPORT = (specifier: string) =>
  new RegExp(`^import\\s+(?!type\\b)[^;]*?from\\s+["']${specifier}["'];`, "m");

// ExcelJS is ~930 KB. Every page that statically imported the Excel helper
// downloaded it on open (Vouchers, Stock Items, Settings and 39 more chunks),
// although only an import or export click needs it.
describe("ExcelJS loads only when an import or export runs", () => {
  it("no application module statically imports the Excel helper", () => {
    const offenders = sourceFiles(CLIENT_SRC)
      .filter((file) => STATIC_VALUE_IMPORT("@/lib/excelHelper").test(readFileSync(file, "utf8")))
      .map((file) => relative(ROOT, file));
    expect(offenders).toEqual([]);
  });

  it("keeps the pure sheet helpers free of the ExcelJS library", () => {
    const source = readFileSync(resolve(CLIENT_SRC, "lib/excelHelperPlainCellValue.ts"), "utf8");
    expect(source).not.toMatch(STATIC_VALUE_IMPORT("exceljs"));
    expect(sheetUtils.encode_cell({ r: 0, c: 27 })).toBe("AB1");
    expect(sheetUtils.aoa_to_sheet([["a"]])).toEqual({ aoa: [["a"]] });
  });

  it("still creates real workbooks through the on-demand helper", async () => {
    const { utils, writeFile } = await import("@/lib/excelHelper");
    const workbook = utils.book_new();
    const sheet = utils.book_append_sheet(
      workbook,
      utils.aoa_to_sheet([
        ["Code", "Qty"],
        ["A1", 2],
      ]),
      "Items"
    );
    expect(sheet.getCell("B2").value).toBe(2);
    expect(typeof writeFile).toBe("function");
  });
});
