/**
 * Supplier stock import validation: files and rows the dialog refuses, the
 * reasons it shows, the error CSV it offers, and that nothing reaches the
 * server until the purchase is valid.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { CATALOG, CSV_HEADER, confirmButton, csvFile, openImport, readyImport, upload } from "./retail-import-page";

const mocks = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: mocks.downloadBlob }));

beforeEach(() => mocks.downloadBlob.mockClear());

const BAD_CSV = [
  CSV_HEADER,
  "Shirts,Zara,M,Blue,0,7.5,20,ZR-0001",
  ',Zara,L,Red,2,"1,50",20,ZR-0001',
  "Shirts,=Bad,S,Black,2,4,9,M!",
  "Shirts,Zara,M,Blue,1,7.5,20,",
].join("\n");

async function blobText(blob: Blob): Promise<string> {
  return await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob);
  });
}

describe("Retail supplier import — validation", () => {
  it("refuses a file that is not a spreadsheet", async () => {
    const page = openImport();
    await screen.findByRole("dialog", { name: /Supplier Stock Import/ });
    // The picker's accept filter is only a hint; a dropped or "All files" choice still reaches the dialog.
    fireEvent.change(screen.getByLabelText("Upload Excel / CSV *"), {
      target: { files: [new File(["x"], "stock.txt", { type: "text/plain" })] },
    });
    expect(await screen.findByText("Choose an .xlsx or .csv spreadsheet")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it.each([
    ["Category,Brand,Quantity\nShirts,Zara,1", "Missing Cost Price column"],
    ["Brand,Quantity\nZara,1", "Missing Category column. Download the supplier template and keep its header row."],
    ["Category,Cost Price,Selling Price\nShirts,1,2", "Missing Quantity column"],
    ["Category,Quantity,Cost\nShirts,1,2", "Missing Selling Price column"],
    [`${CSV_HEADER}\n,,,,,,,`, "No stock rows found in the spreadsheet"],
  ])("explains a spreadsheet the template cannot read (%#)", async (text, message) => {
    const page = openImport();
    await screen.findByRole("dialog", { name: /Supplier Stock Import/ });
    await upload(page, csvFile(text));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("marks every invalid row, keeps it out of the totals and never checks the catalog", async () => {
    const page = openImport();
    await screen.findByRole("dialog", { name: /Supplier Stock Import/ });
    await upload(page, csvFile(BAD_CSV));
    expect(await screen.findByText("4 row(s) have validation errors. No stock was changed.")).toBeInTheDocument();
    expect(screen.getByText("4 lines")).toBeInTheDocument();
    expect(screen.getByText("0 valid")).toBeInTheDocument();
    expect(screen.getByText("0 valid units")).toBeInTheDocument();
    expect(screen.getByText("USD 0.00 estimated cost (valid lines)")).toBeInTheDocument();
    expect(screen.getByText("4 invalid lines")).toBeInTheDocument();
    expect(screen.getByText("4 rows need corrections")).toBeInTheDocument();
    expect(screen.getByText("Quantity must be an integer from 1 to 100,000")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Category is required; Cost Price must be a non-negative number (up to 4 decimals); Duplicate Barcode (also Excel row 2)"
      )
    ).toBeInTheDocument();
    expect(screen.getByText("Barcode must be 4–191 letters, digits or hyphens")).toBeInTheDocument();
    expect(screen.getByText("Duplicate product/size/color (also Excel row 2)")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Recheck catalog" })).toBeNull();
    expect(confirmButton()).toBeDisabled();
    expect(page.writes()).toEqual([]);

    await page.user.click(screen.getByRole("button", { name: "Download all errors (CSV)" }));
    expect(mocks.downloadBlob).toHaveBeenCalledTimes(1);
    const [blob, name] = mocks.downloadBlob.mock.calls[0] as [Blob, string];
    expect(name).toBe("retail_supplier_import_errors.csv");
    expect((await blobText(blob)).split("\r\n")).toEqual([
      '"Excel Row","Item Name","Brand","Problems"',
      '"2","Zara Shirts Blue M","Zara","Quantity must be an integer from 1 to 100,000"',
      '"3","","Zara","Category is required; Cost Price must be a non-negative number (up to 4 decimals); Duplicate Barcode (also Excel row 2)"',
      `"4","'=Bad Shirts Black S","'=Bad","Barcode must be 4–191 letters, digits or hyphens"`,
      '"5","Zara Shirts Blue M","Zara","Duplicate product/size/color (also Excel row 2)"',
    ]);
  });

  it("filters the preview to the rows that need corrections", async () => {
    const page = openImport();
    await screen.findByRole("dialog", { name: /Supplier Stock Import/ });
    await upload(page, csvFile([CSV_HEADER, "Shirts,Zara,M,Blue,2,5,9,", "Shirts,Zara,L,Blue,-1,5,9,"].join("\n")));
    await screen.findByText("1 rows need corrections");
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(3);
    await page.user.click(screen.getByRole("button", { name: "Show only error rows" }));
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent("Quantity must be an integer");
    await page.user.click(screen.getByRole("button", { name: "Show all rows" }));
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(3);
  });

  it("blocks posting while the catalog reports a conflict", async () => {
    const conflict = {
      ...CATALOG,
      decisions: [
        {
          ...CATALOG.decisions[0],
          status: "conflict" as const,
          messages: ["Barcode ZR-0001 belongs to another style"],
        },
        CATALOG.decisions[1],
      ],
      barcodePlans: [{ ...CATALOG.barcodePlans[0], action: "conflict" as const }, CATALOG.barcodePlans[1]],
      summary: { ...CATALOG.summary, conflicts: 1 },
    };
    const page = openImport({ api: (api) => api.post("/api/retail/supplier-import/catalog-preview", conflict) });
    await readyImport(page);
    expect(screen.getAllByText("Barcode ZR-0001 belongs to another style")).toHaveLength(1);
    expect(screen.getByText("Barcode conflict")).toBeInTheDocument();
    expect(screen.getByText("1 rows need corrections")).toBeInTheDocument();
    expect(confirmButton()).toBeDisabled();
  });

  it("reports a failed catalog check and rechecks on request", async () => {
    const page = openImport({
      api: (api) => api.post("/api/retail/supplier-import/catalog-preview", respond(500, { message: "catalog down" })),
    });
    await screen.findByRole("dialog", { name: /Supplier Stock Import/ });
    await upload(page, csvFile([CSV_HEADER, "Shirts,Zara,M,Blue,2,5,9,"].join("\n")));
    expect(await screen.findByText(/Catalog check failed/)).toBeInTheDocument();
    expect(confirmButton()).toBeDisabled();
    page.api.post("/api/retail/supplier-import/catalog-preview", CATALOG);
    await page.user.click(screen.getByRole("button", { name: "Recheck catalog" }));
    await waitFor(() => expect(screen.queryByText(/Catalog check failed/)).toBeNull());
    expect(page.api.callsTo("POST", "/api/retail/supplier-import/catalog-preview")).toHaveLength(2);
  });

  it("rejects a reserved sack code and a wrong invoice attachment before anything is sent", async () => {
    const page = openImport();
    await readyImport(page);
    await page.user.type(screen.getByLabelText("Sack reference (optional)"), "SACK-ID-7");
    expect(screen.getByText("SACK-ID- is reserved for automatically generated codes.")).toBeInTheDocument();
    expect(confirmButton()).toBeDisabled();
    await page.user.clear(screen.getByLabelText("Sack reference (optional)"));
    expect(confirmButton()).toBeEnabled();

    fireEvent.change(screen.getByLabelText("Supplier invoice attachment (optional)"), {
      target: { files: [new File(["%PDF"], "invoice.docx", { type: "application/msword" })] },
    });
    expect(screen.getByText("Use a PDF, JPG or PNG invoice, maximum 10 MB.")).toBeInTheDocument();
    expect(confirmButton()).toBeDisabled();
    expect(page.writes().map((call) => call.path)).toEqual(["/api/retail/supplier-import/catalog-preview"]);
  });

  it("says when suppliers or locations cannot be loaded", async () => {
    openImport({
      api: (api) =>
        api
          .get("/api/suppliers", respond(500, { message: "down" }))
          .get("/api/locations", respond(500, { message: "down" })),
    });
    expect(await screen.findByText("Suppliers could not be loaded.")).toBeInTheDocument();
    expect(await screen.findByText("Locations could not be loaded.")).toBeInTheDocument();
  });

  it("downloads a blank template with the supplier columns", async () => {
    const page = openImport();
    await screen.findByRole("dialog", { name: /Supplier Stock Import/ });
    await page.user.click(screen.getByRole("button", { name: "Download template" }));
    await waitFor(() => expect(mocks.downloadBlob).toHaveBeenCalledTimes(1));
    const [blob, name] = mocks.downloadBlob.mock.calls[0] as [Blob, string];
    expect(name).toBe("retail_supplier_stock_template.xlsx");
    expect(blob.type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  });
});
