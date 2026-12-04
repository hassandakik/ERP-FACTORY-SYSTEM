/**
 * Import Stock Items: each tab reads a real .xlsx upload, previews the rows
 * with their validation status, and posts exactly the valid rows. Only the
 * browser download of the templates is replaced.
 */
import { screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import { respond } from "../pageHarness";
import { openImport, previewRows, upload, workbookFile } from "./importStockItemsPage";

const downloads = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => downloads);

beforeEach(() => downloads.downloadBlob.mockClear());

function downloadedNames(): string[] {
  return downloads.downloadBlob.mock.calls.map((call) => (call as unknown[])[1] as string);
}

describe("Import Stock Items – new items", () => {
  it("previews the file and imports the items with their stock group", async () => {
    const page = await openImport("items", { api: (api) => api.post("/api/stock-items/import", { created: 2 }) });
    await upload(page, "input-file-upload", [
      ["code", "name", "unit", "stockGroupCode"],
      ["A1", " Apple ", "Box", "GRP1"],
      ["B2", "Bag", null, "NOPE"],
    ]);
    expect(await screen.findByText("Preview (2 items)")).toBeInTheDocument();
    expect(previewRows()).toEqual([
      ["A1", "Apple", "Box", "GRP1"],
      ["B2", "Bag", "Bale", "NOPE"],
    ]);

    await page.user.click(screen.getByTestId("button-import"));
    await waitFor(() =>
      expect(page.sent("POST", "/api/stock-items/import")).toEqual([
        {
          items: [
            { companyId: 1, code: "A1", name: "Apple", uom: "Box", active: true, stockGroupId: 1 },
            { companyId: 1, code: "B2", name: "Bag", uom: "Bale", active: true },
          ],
        },
      ])
    );
    expect(await screen.findByText("Import completed successfully! 2 stock items created.")).toBeInTheDocument();
    expect(screen.getByTestId("button-import")).toBeDisabled();

    await page.user.click(screen.getByTestId("button-import-another"));
    expect(screen.queryByText("Preview (2 items)")).toBeNull();
  });

  it("lists missing codes and names and sends nothing", async () => {
    const page = await openImport("items");
    await upload(page, "input-file-upload", [
      ["code", "name"],
      ["A1", "Apple"],
      ["", "No code"],
      ["C3", ""],
    ]);
    expect(await screen.findByText("2 validation errors found:")).toBeInTheDocument();
    expect(screen.getByText("Row 3, code: Code is required")).toBeInTheDocument();
    expect(screen.getByText("Row 4, name: Name is required")).toBeInTheDocument();
    expect(screen.getByTestId("button-import")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("rejects a sheet without the required columns", async () => {
    const page = await openImport("items");
    await upload(page, "input-file-upload", [
      ["sku", "title"],
      ["A1", "Apple"],
    ]);
    expect(
      await screen.findAllByText("Expected: code, name. Found: sku, title. Download the template.")
    ).not.toHaveLength(0);
    expect(screen.queryByTestId("button-import")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("explains a file that is not a workbook and a refused import", async () => {
    const page = await openImport("items", {
      api: (api) => api.post("/api/stock-items/import", respond(409, { message: "Code A1 already exists" })),
    });
    await page.user.upload(screen.getByTestId("input-file-upload"), new File(["not excel"], "items.xlsx"));
    expect(await screen.findAllByText("Please ensure the file is a valid Excel file (.xlsx)")).not.toHaveLength(0);

    await upload(page, "input-file-upload", [
      ["code", "name"],
      ["A1", "Apple"],
    ]);
    await page.user.click(await screen.findByTestId("button-import"));
    expect(await screen.findAllByText(/Code A1 already exists/)).not.toHaveLength(0);
    expect(screen.queryByText(/Import completed successfully/)).toBeNull();
  });

  it("downloads the template", async () => {
    const page = await openImport("items");
    await page.user.click(screen.getByTestId("button-download-template"));
    await waitFor(() => expect(downloadedNames()).toEqual(["stock_items_template.xlsx"]));
  });
});

describe("Import Stock Items – barcodes", () => {
  it("imports only the valid, distinct barcodes and reports unknown codes", async () => {
    const page = await openImport("barcodes", {
      api: (api) =>
        api.post("/api/stock-items/import-barcodes", { imported: 1, skipped: 1, notFound: 1, notFoundCodes: ["ZZ"] }),
    });
    await upload(page, "input-barcode-file-upload", [
      ["Item Code", "Barcode"],
      ["A1", "111"],
      ["a1", "111"],
      ["ZZ", "222"],
      ["B2", null],
    ]);
    expect(await screen.findByText("2 valid")).toBeInTheDocument();
    expect(screen.getByText("1 duplicate")).toBeInTheDocument();
    expect(screen.getByText("1 empty")).toBeInTheDocument();
    expect(previewRows()).toEqual([
      ["2", "A1", "111", "Valid"],
      ["3", "a1", "111", "Duplicate"],
      ["4", "ZZ", "222", "Valid"],
      ["5", "B2", "empty", "Empty"],
    ]);

    await page.user.click(screen.getByRole("button", { name: "Import 2 Barcodes" }));
    await waitFor(() =>
      expect(page.sent("POST", "/api/stock-items/import-barcodes")).toEqual([
        {
          rows: [
            { itemCode: "A1", barcode: "111" },
            { itemCode: "ZZ", barcode: "222" },
          ],
        },
      ])
    );
    expect(await screen.findByText("1 skipped (already assigned)")).toBeInTheDocument();
    expect(screen.getByText("1 item code(s) not found:")).toBeInTheDocument();

    await page.user.click(screen.getByTestId("button-import-barcodes-reset"));
    expect(screen.queryByTestId("row-barcode-preview-0")).toBeNull();
  });

  it("reports an empty file, a failed import and downloads the template", async () => {
    const page = await openImport("barcodes", {
      api: (api) => api.post("/api/stock-items/import-barcodes", respond(500, { message: "Barcode service down" })),
    });
    await upload(page, "input-barcode-file-upload", [["Item Code", "Barcode"]]);
    expect(await screen.findAllByText("The file has no data rows.")).not.toHaveLength(0);
    expect(page.writes()).toEqual([]);

    await upload(page, "input-barcode-file-upload", [
      ["Item Code", "Barcode"],
      ["A1", "111"],
    ]);
    await page.user.click(await screen.findByRole("button", { name: "Import 1 Barcode" }));
    expect(await screen.findAllByText(/Barcode service down/)).not.toHaveLength(0);

    await page.user.click(screen.getByTestId("button-download-barcode-template"));
    await waitFor(() => expect(downloadedNames()).toEqual(["barcode_import_template.xlsx"]));
  });
});

describe("Import Stock Items – categories", () => {
  it("updates categories for the distinct item codes and lists what was not found", async () => {
    const page = await openImport("categories", {
      api: (api) =>
        api.post("/api/stock-items/update-categories", {
          updated: 1,
          notFound: 1,
          categoryNotFound: 1,
          notFoundCodes: ["ZZ"],
          categoryNotFoundNames: ["Spring"],
        }),
    });
    await upload(page, "input-categories-file-upload", [
      ["Item Code", "Category Name"],
      ["A1", "Summer"],
      ["A1", "Winter"],
      ["ZZ", "Spring"],
      [null, "Summer"],
    ]);
    expect(await screen.findByText("2 valid")).toBeInTheDocument();
    expect(previewRows().map((row) => row.at(-1))).toEqual(["Valid", "Duplicate", "Valid", "Empty"]);

    await page.user.click(screen.getByTestId("button-update-categories"));
    await waitFor(() =>
      expect(page.sent("POST", "/api/stock-items/update-categories")).toEqual([
        {
          rows: [
            { itemCode: "A1", categoryName: "Summer" },
            { itemCode: "ZZ", categoryName: "Spring" },
          ],
        },
      ])
    );
    expect(await screen.findByText(/item code\(s\) not found/)).toHaveTextContent("1 item code(s) not found: ZZ");
    expect(screen.getByText(/category name\(s\) not found/)).toHaveTextContent("1 category name(s) not found: Spring");

    await page.user.click(screen.getByRole("button", { name: "Upload Another File" }));
    expect(screen.queryByTestId("button-update-categories")).toBeNull();
  });

  it("reports empty and unreadable files, a failed update and downloads the template", async () => {
    const page = await openImport("categories", {
      api: (api) => api.post("/api/stock-items/update-categories", respond(500, { message: "Update rejected" })),
    });
    await upload(page, "input-categories-file-upload", [["Item Code", "Category Name"]]);
    expect(await screen.findAllByText("Empty File")).not.toHaveLength(0);
    await page.user.upload(screen.getByTestId("input-categories-file-upload"), new File(["x"], "bad.xlsx"));
    expect(await screen.findAllByText("Please upload a valid .xlsx file")).not.toHaveLength(0);
    expect(page.writes()).toEqual([]);

    await page.user.upload(
      screen.getByTestId("input-categories-file-upload"),
      await workbookFile([
        ["Item Code", "Category Name"],
        ["A1", "Summer"],
      ])
    );
    await page.user.click(await screen.findByTestId("button-update-categories"));
    expect(await screen.findAllByText(/Update rejected/)).not.toHaveLength(0);

    await page.user.click(screen.getByTestId("button-download-categories-template"));
    await waitFor(() => expect(downloadedNames()).toEqual(["update_categories_template.xlsx"]));
  });
});
