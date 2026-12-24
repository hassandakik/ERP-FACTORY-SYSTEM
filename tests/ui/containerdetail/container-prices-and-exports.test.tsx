/** New prices for a container from a workbook, and what leaves the page as a file. */
import fs from "node:fs";
import { beforeEach, afterEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import * as excelHelper from "@/lib/excelHelper";
import { captureDownloads } from "../downloads";
import { respond } from "../pageHarness";
import { CONTAINER, exported, openContainer, pick } from "./erpContainer";

const PREVIEW = `${CONTAINER}/price-import/preview`;
const APPLY = `${CONTAINER}/price-import/apply`;

let downloads: ReturnType<typeof captureDownloads>;
/** The PDF library saves through the file system when it runs under Node. */
let pdf: MockInstance<typeof fs.writeFileSync>;
const pdfNames = () => pdf.mock.calls.map(([name]) => name);
beforeEach(() => {
  downloads = captureDownloads();
  pdf = vi.spyOn(fs, "writeFileSync").mockImplementation(() => undefined);
});
afterEach(() => {
  downloads.restore();
  pdf.mockRestore();
});

async function workbook(cells: Array<Array<string | number>>) {
  const book = new excelHelper.ExcelJS.Workbook();
  const sheet = book.addWorksheet("Prices");
  for (const row of cells) sheet.addRow(row);
  return new File([await book.xlsx.writeBuffer()], "prices.xlsx");
}

const line = (status: string, over: object = {}) => ({
  barcode: `C-${status}`,
  itemName: null,
  status,
  currentRate: null,
  newRate: null,
  ...over,
});

describe("importing prices", () => {
  async function openImport(setup?: Parameters<typeof openContainer>[0]) {
    const page = await openContainer(setup);
    await pick(page, "Export", "Import Pricing (Excel)");
    await screen.findByRole("dialog", { name: "Import Pricing from Excel" });
    return page;
  }
  const upload = (page: Awaited<ReturnType<typeof openContainer>>, file: File) =>
    page.user.upload(screen.getByTestId("input-price-import-file"), file);

  it("shows what would change and saves only that", async () => {
    const page = await openImport((api) => {
      api.post(PREVIEW, {
        preview: [
          line("will_update", { itemName: "Shirts", lineItemIds: [91, 93], currentRate: 20, newRate: 22.5 }),
          line("no_change", { lineItemIds: [92], currentRate: 50, newRate: 50 }),
          line("not_found"),
          line("not_in_container"),
          line("invalid_price"),
          line("invalid"),
        ],
      });
      api.post(APPLY, respond(409, { message: "Container is locked" }));
    });
    await upload(
      page,
      await workbook([
        ["Prices for August"],
        ["Code", "Name", "Unit Price"],
        ["S1", "Shirts", 22.5],
        ["", "blank", 3],
        ["B1", "Bags", 50],
      ])
    );
    expect(await screen.findByText("Will Update")).toBeInTheDocument();
    expect(page.sent("POST", PREVIEW)).toEqual([
      {
        rows: [
          { barcode: "S1", price: "22.5" },
          { barcode: "B1", price: "50" },
        ],
      },
    ]);
    for (const label of ["No Change", "Not Found", "Not in Container", "Invalid Price", "Invalid Row"])
      expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByText(/^1 item\(s\) will be updated/)).toHaveTextContent("1 not found · 1 not in this container");
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Container is locked")).toBeInTheDocument();
    page.api.post(APPLY, { updated: 2 });
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("2 line item(s) updated successfully.")).toBeInTheDocument();
    expect(page.sent("POST", APPLY).at(-1)).toEqual({ rows: [{ lineItemIds: [91, 93], newRate: 22.5 }] });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("reads columns A and B when there are no headers, also from a dropped file", async () => {
    const page = await openImport((api) => api.post(PREVIEW, { preview: [] }));
    fireEvent.drop(screen.getByTestId("dropzone-price-import"), {
      dataTransfer: { files: [await workbook([["S1", 22.5]])] },
    });
    expect(await screen.findByText("No rows found in the file.")).toBeInTheDocument();
    expect(page.sent("POST", PREVIEW)).toEqual([{ rows: [{ barcode: "S1", price: "22.5" }] }]);
  });

  it("explains a file it cannot use", async () => {
    const page = await openImport((api) => api.post(PREVIEW, respond(400, { message: "Too many rows" })));
    await upload(page, await workbook([["barcode", "colour"]]));
    expect(await screen.findByText(/^Could not detect columns\./)).toBeInTheDocument();
    await upload(page, await workbook([["barcode", "price"]]));
    expect(await screen.findByText("No data rows found in the Excel file.")).toBeInTheDocument();
    await upload(page, new File(["nothing"], "x.xlsx"));
    expect(await screen.findByText(/^Could not read Excel file:/)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await upload(page, await workbook([["S1", 1]]));
    expect(await screen.findByText("Too many rows")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /^Close/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("exporting", () => {
  async function cells(index: number) {
    const book = await excelHelper.read(await downloads.files[index].blob.arrayBuffer(), { type: "array" });
    const rows: unknown[][] = [];
    book.Sheets[book.SheetNames[0]].eachRow((row) => rows.push((row.values as unknown[]).slice(1)));
    return rows;
  }

  it("writes the full sheet with prices and a sheet without them", async () => {
    const page = await openContainer();
    await pick(page, "Export", "Full Export");
    expect(await screen.findByText("Export successful", {}, { timeout: 8000 })).toBeInTheDocument();
    await pick(page, "Export", "No Cost / Freight Export");
    expect(await screen.findByText("No-cost export downloaded", {}, { timeout: 8000 })).toBeInTheDocument();
    expect(downloads.names()).toEqual([
      expect.stringMatching(/^container.MSKU42.*\.xlsx$/i),
      expect.stringMatching(/^container.MSKU42.no.cost.*\.xlsx$/i),
    ]);
    expect((await cells(0)).slice(0, 2)).toEqual([
      ["Code", "Name", "Qty", "Rate", "Value"],
      ["S1", "Shirts", "2.5", "20", "50"],
    ]);
    expect((await cells(1)).slice(2)).toEqual([
      ["NO", "BARCODE", "DESCRIPTION", "Q'TY"],
      [1, "B1", "Bags", 1],
      [2, "S1", "Shirts", 2.5],
      ["TOTAL Q'TY", "TOTAL Q'TY", "TOTAL Q'TY", { formula: "SUM(D4:D5)" }],
    ]);
  }, 25000);

  it("writes the PDF, and does not claim one when the data is missing", async () => {
    const page = await openContainer();
    await pick(page, "Export", "Export PDF");
    await waitFor(() => expect(pdfNames()).toEqual([expect.stringMatching(/^container.MSKU42.no.cost.*\.pdf$/i)]), {
      timeout: 10000,
    });
    page.api.get(`${CONTAINER}/export`, { container: null });
    await pick(page, "Export", "Export PDF");
    expect(await screen.findByText("PDF export failed")).toBeInTheDocument();
  }, 20000);

  it("says why there is no file", async () => {
    const page = await openContainer((api) => api.get(`${CONTAINER}/export`, respond(403, { message: "Not allowed" })));
    await pick(page, "Export", "Full Export");
    expect(await screen.findByText("Not allowed")).toBeInTheDocument();
    page.api.get(`${CONTAINER}/export`, respond(500, {}));
    await pick(page, "Export", "No Cost / Freight Export");
    expect((await screen.findAllByText("Export failed")).length).toBeGreaterThan(1);
    page.api.get(`${CONTAINER}/export`, exported);
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await pick(page, "Export", "Full Export");
    await pick(page, "Export", "No Cost / Freight Export");
    expect((await screen.findAllByText("Not available offline")).length).toBeGreaterThan(0);
    online.mockRestore();
    expect(downloads.files).toEqual([]);
  }, 20000);

  it("prints once when opened to print", async () => {
    window.history.replaceState(null, "", "/containers/42?print=true&from=list");
    await openContainer();
    await waitFor(() => expect(pdfNames()).toEqual([expect.stringMatching(/^container.MSKU42.no.cost.*\.pdf$/i)]), {
      timeout: 10000,
    });
    expect(window.location.search).toBe("?from=list");
  }, 15000);
});
