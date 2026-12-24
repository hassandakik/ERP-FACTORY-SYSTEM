/** The lines of a proforma: quantities, prices, totals, and workbooks in and out. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import * as excelHelper from "@/lib/excelHelper";
import { captureDownloads, workbookBytes } from "../downloads";
import { fill } from "../pageControls";
import { respond } from "../pageHarness";
import { line, openOne, openProformas, PROFORMAS } from "./proformaPage";

const LINES = `${PROFORMAS}/20/lines`;
const IMPORT = `${PROFORMAS}/20/import-lines`;
const field = (name: string) => screen.getByRole("textbox", { name });

async function workbook(rows: Array<Record<string, unknown>>) {
  const book = excelHelper.utils.book_new();
  excelHelper.utils.book_append_sheet(book, excelHelper.utils.json_to_sheet(rows), "Proforma");
  return new File([await book.xlsx.writeBuffer()], "lines.xlsx");
}

describe("proforma lines", () => {
  it("totals quantities and values", async () => {
    const page = await openProformas();
    await openOne(page);
    expect(screen.getByTestId("row-line-31")).toHaveTextContent("A1Shirts1025.50255.00");
    expect(screen.getByTestId("total-proforma-qty")).toHaveTextContent("13");
    expect(screen.getByTestId("total-proforma-amount")).toHaveTextContent("285.30");
  });

  it("adds a line, keeping what was typed when it is refused", async () => {
    const page = await openProformas((api) => api.post(LINES, respond(400, { message: "Barcode already listed" })));
    await openOne(page);
    await page.user.click(screen.getByRole("button", { name: "Add Line" }));
    expect(screen.getByText("All lines are visible while editing.")).toBeInTheDocument();
    await fill(field("Barcode"), "C1");
    await fill(field("Item Name"), "Caps");
    await fill(field("Qty"), "4");
    await fill(field("Price/Bale"), "2.25");
    expect(screen.getByText("9.00")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Barcode already listed")).toBeInTheDocument();
    expect(field("Barcode")).toHaveValue("C1");
    page.api.post(LINES, respond(201, line({ id: 33 })));
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Barcode" })).toBeNull());
    expect(page.sent("POST", LINES).at(-1)).toEqual({
      barcode: "C1",
      itemName: "Caps",
      qty: "4",
      weightPerBale: "0",
      pricePerBale: "2.25",
    });
    await page.user.click(screen.getByRole("button", { name: "Add Line" }));
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("textbox", { name: "Barcode" })).toBeNull();
  });

  it("changes a line without losing its weight, and deletes one", async () => {
    const page = await openProformas((api) => {
      api.patch("/api/supplier-proforma-lines/31", respond(403, { message: "Not allowed" }));
      api.delete("/api/supplier-proforma-lines/32", respond(409, { message: "Line is in use" }));
    });
    await openOne(page);
    await page.user.click(screen.getByTestId("button-edit-line-31"));
    await fill(field("Barcode"), "A2");
    await fill(field("Item Name"), "Tops");
    await fill(field("Qty"), "11");
    await fill(field("Price/Bale"), "20");
    expect(screen.getByTestId("row-line-31")).toHaveTextContent("220.00");
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Not allowed")).toBeInTheDocument();
    page.api.patch("/api/supplier-proforma-lines/31", line());
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Barcode" })).toBeNull());
    expect(page.sent("PATCH", "/api/supplier-proforma-lines/31").at(-1)).toEqual({
      barcode: "A2",
      itemName: "Tops",
      qty: "11",
      weightPerBale: "45.000",
      pricePerBale: "20",
    });
    await page.user.click(screen.getByTestId("button-edit-line-31"));
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    const remove = async () => {
      await page.user.click(screen.getByTestId("button-delete-line-32"));
      await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    };
    await remove();
    expect(await screen.findByText("Line is in use")).toBeInTheDocument();
    page.api.delete("/api/supplier-proforma-lines/32", { success: true });
    page.api.get(`${PROFORMAS}/20`, { reference: "PF-20", lines: [line()] });
    await remove();
    await waitFor(() => expect(screen.getByTestId("total-proforma-amount")).toHaveTextContent("255.00"));
  });

  it("imports the lines of a workbook, reading prices as people write them", async () => {
    const page = await openProformas((api) => api.post(IMPORT, { imported: 2 }));
    await openOne(page);
    await page.user.click(screen.getByRole("button", { name: "Import Excel" }));
    const file = screen.getByLabelText("Import Excel", { selector: "input" });
    await page.user.upload(
      file,
      await workbook([
        {
          Barcode: "D1",
          "Item Name": "Socks",
          Qty: "1,200",
          "Weight per Bale": "45 kg",
          "Price per Bale": "$1,025.50",
        },
        { Barcode: "D2", "Item Name": "Ties", Qty: "-3", "Weight per Bale": "", "Price per Bale": "n/a" },
        { Barcode: "", "Item Name": "No code", Qty: 1 },
      ])
    );
    expect(await screen.findByText("2 lines imported")).toBeInTheDocument();
    expect(page.sent("POST", IMPORT)).toEqual([
      {
        lines: [
          { barcode: "D1", itemName: "Socks", qty: 1200, weightPerBale: "45", pricePerBale: "1025.5" },
          { barcode: "D2", itemName: "Ties", qty: 0, weightPerBale: "0", pricePerBale: "0" },
        ],
      },
    ]);
  });

  it("refuses a workbook without barcodes, one it cannot read, and reports a refusal", async () => {
    const page = await openProformas((api) => api.post(IMPORT, respond(400, { message: "Too many lines" })));
    await openOne(page);
    await page.user.click(screen.getByRole("button", { name: "Import Excel" }));
    const file = screen.getByLabelText("Import Excel", { selector: "input" });
    await page.user.upload(file, await workbook([{ "Item Name": "No code" }]));
    expect(await screen.findByText("No data found")).toBeInTheDocument();
    await page.user.upload(file, new File(["not a workbook"], "x.xlsx"));
    expect(await screen.findByText("Parse error")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await page.user.upload(file, await workbook([{ Barcode: "D1" }]));
    expect(await screen.findByText("Too many lines")).toBeInTheDocument();
  });

  it("downloads the template and the proforma", async () => {
    const downloads = captureDownloads();
    const page = await openProformas((api) => api.get(`${PROFORMAS}/20/export-excel`, workbookBytes()));
    await page.user.click(screen.getByRole("button", { name: "Download template" }));
    await waitFor(() => expect(downloads.names()).toEqual(["proforma_template.xlsx"]));
    await openOne(page);
    await page.user.click(screen.getByTestId("button-export-excel"));
    await waitFor(() => expect(downloads.names()[1]).toMatch(/^supplier-proforma-20.*\.xlsx$/));
    page.api.get(`${PROFORMAS}/20/export-excel`, respond(500, { message: "Export broke" }));
    await page.user.click(screen.getByTestId("button-export-excel"));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    downloads.restore();
  });
});
