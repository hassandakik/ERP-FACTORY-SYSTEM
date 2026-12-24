/**
 * Catches what a screen downloads (jsdom has no object URLs) and opens it as the real workbook a user would get.
 *
 *   const downloads = captureDownloads();   // inside describe(), registers its own hooks
 *   await page.user.click(exportButton);
 *   const { name, workbook } = await downloads.workbook();
 */
import ExcelJS from "exceljs";
import { waitFor } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { afterEach, beforeEach, expect, vi } from "vitest";

export function captureDownloads() {
  const files: Array<{ name: string; blob: Blob }> = [];
  const original = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL };
  let click: { mockRestore: () => void } | undefined;

  beforeEach(() => {
    files.length = 0;
    let latest = new Blob([]);
    Object.assign(URL, {
      createObjectURL: (blob: Blob) => {
        latest = blob;
        return "blob:download";
      },
      revokeObjectURL: () => undefined,
    });
    click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      files.push({ name: this.download, blob: latest });
    });
  });
  afterEach(() => {
    click?.mockRestore();
    Object.assign(URL, original);
  });

  /** The newest download once `count` files have arrived. */
  async function workbook(count = 1) {
    await waitFor(() => expect(files).toHaveLength(count), { timeout: 15_000 });
    const { name, blob } = files[count - 1];
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await blob.arrayBuffer());
    return { name, workbook: book };
  }
  return { files, workbook };
}

/** What /api/excel-export/appearance answers for a company that kept the standard look. */
export const EXCEL_APPEARANCE = { appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS, companyName: "Test Co" };

/** Every non-empty row of a sheet as plain values, title and filter rows included. */
export function sheetRows(sheet: ExcelJS.Worksheet | undefined): unknown[][] {
  const rows: unknown[][] = [];
  sheet?.eachRow((row) => {
    const values: unknown[] = [];
    row.eachCell({ includeEmpty: true }, (cell) => values.push(cell.value));
    rows.push(values);
  });
  return rows;
}
