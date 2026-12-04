/** Mount Import Stock Items on a tab and build real .xlsx files to upload. */
import React from "react";
import { screen } from "@testing-library/react";
import ImportStockItems from "@/pages/ImportStockItems";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export type Cell = string | number | null;

/** A one-sheet workbook: the first row is the header row. */
export async function workbookFile(rows: Cell[][], name = "items.xlsx"): Promise<File> {
  const { ExcelJS } = await import("@/lib/excelHelper");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Sheet1");
  for (const row of rows) sheet.addRow(row);
  const buffer = await workbook.xlsx.writeBuffer();
  return new File([buffer], name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export async function openImport(
  tab: "items" | "barcodes" | "categories",
  options: RenderPageOptions = {}
): Promise<RenderedPage> {
  const page = renderPage(<ImportStockItems />, {
    route: "/import-stock-items",
    ...options,
    api: (api) => {
      api.get("/api/stock-groups", [{ id: 1, code: "GRP1", name: "Fruit" }]);
      options.api?.(api);
    },
  });
  if (tab !== "items")
    await page.user.click(screen.getByTestId(tab === "barcodes" ? "tab-barcodes" : "tab-categories"));
  return page;
}

export async function upload(page: RenderedPage, testId: string, rows: Cell[][]): Promise<void> {
  await page.user.upload(await screen.findByTestId(testId), await workbookFile(rows));
}

/** Text of each preview row's cells, header excluded. */
export function previewRows(): string[][] {
  const [table] = screen.getAllByRole("table");
  return Array.from(table.querySelectorAll("tbody tr")).map((row) =>
    Array.from(row.querySelectorAll("td")).map((cell) => cell.textContent ?? "")
  );
}
