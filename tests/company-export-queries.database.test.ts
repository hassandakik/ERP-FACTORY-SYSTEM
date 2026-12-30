/** Every query of the full company backup runs on the real tables: a broken one leaves an empty sheet. */
import { describe, expect, it } from "vitest";
import { readExcel } from "../server/excelHelper";
import { streamCompanyWorkbookDirect } from "../server/services/export-excel/workbook";

describe("company backup queries", () => {
  it.each([
    [undefined, undefined],
    ["2026-01-01", "2026-12-31"],
  ])("reads every sheet from %s to %s", async (from, to) => {
    const book = await readExcel(await streamCompanyWorkbookDirect(1, from, to));
    const counts = new Map<string, unknown>();
    book.Sheets.SUMMARY.eachRow((row) => counts.set(String(row.getCell(1).value), row.getCell(2).value));
    expect(counts.size).toBeGreaterThan(100);
    expect([...counts].filter(([, count]) => String(count).startsWith("NOT EXPORTED"))).toEqual([]);
  });
});
