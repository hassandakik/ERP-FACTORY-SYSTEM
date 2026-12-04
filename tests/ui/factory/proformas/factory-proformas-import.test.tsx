/**
 * Importing a proforma from a spreadsheet: real .xlsx and .csv files built here
 * are read in the dialog, previewed, and posted as one bulk proforma.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import ExcelJS from "exceljs";
import { respond } from "../../pageHarness";
import { dialog, openProformas, within } from "./factoryProformasPage";

const downloads = vi.hoisted(() => ({ files: [] as Array<{ blob: Blob; name: string }> }));
// jsdom cannot save a file; record what would have been downloaded instead.
vi.mock("@/lib/downloadBlob", () => ({
  BLOB_DOWNLOAD_GRACE_MS: 0,
  downloadBlob: (blob: Blob, name: string) => downloads.files.push({ blob, name }),
}));

async function xlsxFile(name: string, rows: Array<Array<string | number>>): Promise<File> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Proforma");
  rows.forEach((row) => sheet.addRow(row));
  const buffer = await workbook.xlsx.writeBuffer();
  return new File([buffer], name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

async function openImport() {
  const page = openProformas({ api: (api) => api.post("/api/factory/customer-proformas/bulk", { id: 30 }) });
  await page.user.click(await screen.findByTestId("button-import-excel-proforma"));
  return { page, importDialog: dialog("Import Proforma from Excel") };
}

describe("Factory proforma spreadsheet import", () => {
  it("reads an .xlsx with flexible column names and creates the proforma", async () => {
    const { page, importDialog } = await openImport();
    expect(importDialog).toHaveTextContent("CustomerAcme Traders");
    const file = await xlsxFile("summer_2027-pricing.xlsx", [
      ["SKU", "Description", "Qty", "Rate"],
      ["A-101", "Mixed Cotton", 10, 45.5],
      ["B-202", "White Cotton", 4, ""],
      ["", "No code", 2, 9],
      ["C-303", "Bad qty", 0, 9],
    ]);
    await page.user.upload(within(importDialog).getByTestId("input-file-excel"), file);

    expect(await within(importDialog).findByText("Preview — 2 rows ready to import")).toBeInTheDocument();
    expect(within(importDialog).getByText("Some rows were skipped:")).toBeInTheDocument();
    expect(within(importDialog).getByText("Row 4: Missing article code — skipped")).toBeInTheDocument();
    expect(within(importDialog).getByText('Row 5: Invalid quantity "0" — skipped')).toBeInTheDocument();
    expect(within(importDialog).getByTestId("row-excel-preview-0")).toHaveTextContent("A-101Mixed Cotton1045.50");
    expect(within(importDialog).getByTestId("row-excel-preview-1")).toHaveTextContent("B-202White Cotton4—");
    // The file name suggests the proforma name.
    expect(within(importDialog).getByTestId("input-excel-import-name")).toHaveValue("summer 2027 pricing");

    const create = within(importDialog).getByTestId("button-confirm-excel-import");
    expect(create).toHaveTextContent("Create Proforma (2 lines)");
    // A destination is required before anything is sent.
    expect(create).toBeDisabled();
    await page.user.type(within(importDialog).getByTestId("input-excel-import-destination"), " MALI ");
    await page.user.click(create);

    await waitFor(() => expect(page.sent("POST", "/api/factory/customer-proformas/bulk")).toHaveLength(1));
    expect(page.sent("POST", "/api/factory/customer-proformas/bulk")[0]).toEqual({
      customerId: 5,
      name: "summer 2027 pricing",
      destination: "MALI",
      isActive: false,
      lines: [
        { articleCode: "A-101", productName: "Mixed Cotton", quantity: "10", pricePerBale: "45.5" },
        { articleCode: "B-202", productName: "White Cotton", quantity: "4", pricePerBale: "0" },
      ],
    });
    expect(await screen.findByText("Excel data imported successfully")).toBeInTheDocument();
  });

  it("reads a dropped .csv and keeps a name the user already typed", async () => {
    const { page, importDialog } = await openImport();
    await page.user.type(within(importDialog).getByTestId("input-excel-import-name"), "Kinshasa list");
    const csv = new File(["Article Code,Product Name,Quantity,Price Per Bale\nK-1,Kitenge,7,12.5\n"], "list.csv", {
      type: "text/csv",
    });
    fireEvent.drop(within(importDialog).getByTestId("dropzone-excel-import"), { dataTransfer: { files: [csv] } });
    expect(await within(importDialog).findByText("Preview — 1 row ready to import")).toBeInTheDocument();
    expect(within(importDialog).getByTestId("input-excel-import-name")).toHaveValue("Kinshasa list");
    expect(page.writes()).toEqual([]);
  });

  it("explains a sheet with no usable rows and sends nothing", async () => {
    const { page, importDialog } = await openImport();
    const file = await xlsxFile("bad.xlsx", [
      ["Code", "Name", "Quantity"],
      ["", "", 1],
      ["X-1", "", 1],
    ]);
    await page.user.upload(within(importDialog).getByTestId("input-file-excel"), file);
    expect(await within(importDialog).findByText("Could not parse file:")).toBeInTheDocument();
    expect(
      within(importDialog).getByText("Row 2: Missing article code and product name — skipped")
    ).toBeInTheDocument();
    expect(within(importDialog).getByText("Row 3: Missing product name — skipped")).toBeInTheDocument();
    expect(
      within(importDialog).getByText(
        "No valid rows found. Check that columns are named: Article Code, Product Name, Quantity, Price Per Bale"
      )
    ).toBeInTheDocument();
    expect(within(importDialog).getByTestId("button-confirm-excel-import")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("says when the sheet is empty or the file cannot be read", async () => {
    const { page, importDialog } = await openImport();
    await page.user.upload(
      within(importDialog).getByTestId("input-file-excel"),
      await xlsxFile("empty.xlsx", [["Code"]])
    );
    expect(await within(importDialog).findByText("The sheet appears to be empty")).toBeInTheDocument();

    fireEvent.drop(within(importDialog).getByTestId("dropzone-excel-import"), {
      dataTransfer: { files: [new File(["   "], "blank.csv", { type: "text/csv" })] },
    });
    expect(await within(importDialog).findByText("Failed to read file: CSV file is empty")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("keeps the dialog open when the server refuses the import, and cancels cleanly", async () => {
    const { page, importDialog } = await openImport();
    page.api.post("/api/factory/customer-proformas/bulk", respond(400, { message: "Unknown article K-1" }));
    fireEvent.drop(within(importDialog).getByTestId("dropzone-excel-import"), {
      dataTransfer: { files: [new File(["code,name,qty\nK-1,Kitenge,7\n"], "k.csv")] },
    });
    await within(importDialog).findByText("Preview — 1 row ready to import");
    await page.user.type(within(importDialog).getByTestId("input-excel-import-destination"), "MALI");
    await page.user.click(within(importDialog).getByTestId("button-confirm-excel-import"));
    expect(await screen.findByText("Unknown article K-1")).toBeInTheDocument();

    await page.user.click(within(importDialog).getByTestId("button-cancel-excel-import"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Import Proforma from Excel" })).toBeNull());
  });

  it("downloads a template workbook with the expected columns", async () => {
    downloads.files.length = 0;
    const { page, importDialog } = await openImport();
    await page.user.click(within(importDialog).getByTestId("button-download-template"));
    await waitFor(() => expect(downloads.files).toHaveLength(1));
    expect(downloads.files[0].name).toBe("proforma_template.xlsx");

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await downloads.files[0].blob.arrayBuffer());
    const rows: unknown[][] = [];
    workbook.worksheets[0].eachRow((row) => rows.push((row.values as unknown[]).slice(1)));
    expect(rows).toEqual([
      ["Article Code", "Product Name", "Quantity", "Price Per Bale"],
      ["A001", "Mixed Cotton Bales", 50, 45],
      ["A002", "White Cotton Bales", 30, 52.5],
      ["B001", "Polyester Mix Bales", 20, 38],
    ]);
  });
});
