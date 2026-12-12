/** Mount Factory Import on a tab and build the .csv / .xlsx files a user uploads. */
import React from "react";
import { screen } from "@testing-library/react";
import FactoryImport from "@/pages/factory/factoryimport/FactoryImport";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";

export type Cell = string | number | null;

/** A one-sheet workbook whose first row is the header row. */
export async function workbookFile(rows: Cell[][], name = "import.xlsx"): Promise<File> {
  const { ExcelJS } = await import("@/lib/excelHelper");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Sheet1");
  for (const row of rows) sheet.addRow(row);
  const buffer = await workbook.xlsx.writeBuffer();
  return new File([buffer], name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export function csvFile(lines: string[], name = "import.csv"): File {
  return new File([lines.join("\n")], name, { type: "text/csv" });
}

export function openImport(tab = "", options: RenderPageOptions = {}): RenderedPage {
  // The hub reads and writes its tab in the browser address.
  const route = "/factory/import" + (tab ? `?tab=${tab}` : "");
  window.history.replaceState(null, "", route);
  return renderPage(<FactoryImport />, {
    route,
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
  });
}

export async function upload(page: RenderedPage, templateType: string, file: File): Promise<void> {
  await page.user.upload(await screen.findByTestId(`input-file-${templateType}`), file);
}

/** Text of each preview row's cells. */
export function previewRows(): string[][] {
  const table = screen.getByRole("table");
  return Array.from(table.querySelectorAll("tbody tr")).map((row) =>
    Array.from(row.querySelectorAll("td")).map((cell) => cell.textContent ?? "")
  );
}
