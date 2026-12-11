/**
 * Bale import (factory settings admin tool): template download, parsing an
 * uploaded workbook into the preview (dates, quantities, refs), the exact
 * import request, and the parse/server failures that import nothing.
 */
import { screen, waitFor } from "@testing-library/react";
import ExcelJS from "exceljs";
import { vi } from "vitest";
import { ImportBalesTab } from "@/pages/factory/bale-stock-entry/ImportBalesTab";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE, choose } from "../invoices/factoryTestKit";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);
beforeEach(() => downloads.downloadBlob.mockReset());

const IMPORT = "/api/factory/bales/import";
// Two active warehouses: with only one, the operational-location rule picks it
// automatically and the user never chooses.
const locations = [
  { id: 4, name: "Main Warehouse", active: true },
  // A second open warehouse: with only one, the picker preselects it.
  { id: 6, name: "Overflow Warehouse", active: true },
  { id: 5, name: "Closed Store", active: false },
  { id: 6, name: "Side Store", active: true },
];

async function workbook(rows: unknown[][], name = "bales.xlsx"): Promise<File> {
  const book = new ExcelJS.Workbook();
  book.addWorksheet("Bales").addRows(rows);
  const buffer = await book.xlsx.writeBuffer();
  return new File([buffer], name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

const HEADER = ["ITEM NAME", "WEIGHT", "ITEM BARCODE", "QUANTITY", "PRODUCTION DATE", "REF NUMBER"];

function open(options: RenderPageOptions = {}) {
  const { api, ...rest } = options;
  return renderPage(<ImportBalesTab />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      fake.get("/api/locations", locations);
      api?.(fake);
    },
  });
}

describe("Bale import", () => {
  it("previews the uploaded bales and imports them to the chosen warehouse", async () => {
    const page = open({ api: (api) => api.post(IMPORT, { imported: 3 }) });
    const file = await workbook([
      ["Bale import sheet"],
      HEADER,
      ["Lady Dress", 45, "HMD-101", 2, "14/03/2026", "MYREF-1"],
      ["Mens Shirt", 40.5, "HMS-202", "", 46095, ""],
      ["", 30, "SKIP", 1, "", ""],
      ["Kids Mix", "", "HKM-303", 1, "2026-03-15", ""],
    ]);
    await page.user.upload(screen.getByTestId("input-import-file"), file);
    expect(await screen.findByText("Preview (3 rows)")).toBeInTheDocument();
    expect(screen.getByTestId("badge-file-name")).toHaveTextContent("bales.xlsx");
    expect(screen.getByTestId("text-import-date-0")).toHaveTextContent("2026-03-14");
    expect(screen.getByTestId("text-import-date-1")).toHaveTextContent("2026-03-14");
    expect(screen.getByTestId("text-import-qty-1")).toHaveTextContent("1");
    expect(screen.getByTestId("text-import-ref-1")).toHaveTextContent("auto");
    const submit = screen.getByTestId("button-import-submit");
    expect(submit).toHaveTextContent("Import 3 Bales");
    expect(submit).toBeDisabled();
    await choose(page, screen.getByTestId("select-import-location"), "Main Warehouse");
    expect(screen.queryByRole("option", { name: "Closed Store" })).not.toBeInTheDocument();
    await page.user.click(submit);
    await waitFor(() =>
      expect(page.sent("POST", IMPORT)).toEqual([
        {
          erpLocationId: 4,
          bales: [
            {
              itemName: "Lady Dress",
              weight: "45",
              barcode: "HMD-101",
              quantity: 2,
              productionDate: "2026-03-14",
              refNumber: "MYREF-1",
            },
            {
              itemName: "Mens Shirt",
              weight: "40.5",
              barcode: "HMS-202",
              quantity: 1,
              productionDate: "2026-03-14",
              refNumber: "",
            },
            {
              itemName: "Kids Mix",
              weight: "",
              barcode: "HKM-303",
              quantity: 1,
              productionDate: "2026-03-15",
              refNumber: "",
            },
          ],
        },
      ])
    );
    expect(await screen.findByText("3 bale(s) imported successfully")).toBeInTheDocument();
    expect(screen.getByTestId("text-import-empty")).toBeInTheDocument();
  });

  it("shows the server's refusal and keeps the preview", async () => {
    const page = open({ api: (api) => api.post(IMPORT, respond(400, { message: "Unknown barcode HMD-101" })) });
    await page.user.upload(
      screen.getByTestId("input-import-file"),
      await workbook([HEADER, ["Lady Dress", 45, "HMD-101", 1]])
    );
    await choose(page, await screen.findByTestId("select-import-location"), "Main Warehouse");
    await page.user.click(await screen.findByTestId("button-import-submit"));
    expect(await screen.findByText("Unknown barcode HMD-101")).toBeInTheDocument();
    expect(screen.getByText("Preview (1 rows)")).toBeInTheDocument();
  });

  it("refuses a workbook without the ITEM NAME header", async () => {
    const page = open();
    await page.user.upload(
      screen.getByTestId("input-import-file"),
      await workbook([
        ["NAME", "KG"],
        ["Lady Dress", 45],
      ])
    );
    expect(await screen.findByText("Could not find header row with 'ITEM NAME' column")).toBeInTheDocument();
    expect(screen.getByTestId("text-import-empty")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("refuses a workbook with no bale rows and a file that is not a workbook", async () => {
    const page = open();
    await page.user.upload(screen.getByTestId("input-import-file"), await workbook([HEADER]));
    expect(await screen.findByText("No data rows found in the Excel file")).toBeInTheDocument();
    await page.user.upload(screen.getByTestId("input-import-file"), new File(["not a workbook"], "bad.xlsx"));
    expect(await screen.findByText("Parse Error")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("downloads the import template", async () => {
    const page = open();
    await page.user.click(screen.getByTestId("button-download-template"));
    await waitFor(() => expect(downloads.downloadBlob).toHaveBeenCalledTimes(1));
    const [blob, name] = downloads.downloadBlob.mock.calls[0];
    expect(name).toBe("bale_import_template.xlsx");
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await (blob as Blob).arrayBuffer());
    const sheet = book.getWorksheet("Bale Import Template");
    expect(sheet?.getRow(1).values).toEqual([undefined, ...HEADER]);
    expect(sheet?.getRow(2).values).toEqual([undefined, "Cotton Bale B1", 25, "ART001", 1, "2026-03-14", "MYREF-001"]);
  });
});
