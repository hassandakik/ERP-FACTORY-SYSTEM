/**
 * POS import in a local currency: the sheet's Kwacha or CFA prices are posted in
 * USD at the rate of the sale date, the printed receipt repeats the sheet's own
 * amounts, and a sale without an approved rate is stopped before it is sent.
 */
import React from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import POSImport from "@/pages/pos/POSImport";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";
import { captureDownloads } from "../excelDownloads";

const SHOP = { id: 7, name: "Market Shop" };
const CASH = { id: 31, code: "1000", name: "Shop Cash", accountType: "Cash" };
/** The first bytes of any .xlsx file. */
const XLSX_BYTES = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14]);
const LINE = { barcode: "111", quantity: 2, rate: 624, stockItemId: 1, stockItemName: "Rice 25kg", remainingStock: 38 };
const ZMW = { base: "USD", display: "ZMW", rate: 20.8, selected: "ZMW" };

function openImport(options: RenderPageOptions = {}) {
  return renderPage(<POSImport />, {
    ...options,
    api: (api) => {
      api.get("/api/locations", [SHOP]);
      api.get("/api/ledger-accounts", [CASH]);
      api.get("/api/customers/for-pos", [{ id: 61, legalName: "Ahmed Traders" }]);
      api.post("/api/pos-import/parse", { items: [{ barcode: "111", quantity: 2, rate: 624 }], totalValue: 1248 });
      api.post("/api/pos-import/validate", { errors: [], warnings: [], validatedItems: [LINE] });
      options.api?.(api);
    },
  });
}

async function choose(page: RenderedPage, field: string, option: string) {
  await page.user.click(screen.getByRole("combobox", { name: field }));
  await page.user.click(await screen.findByRole("option", { name: option }));
}

async function parseSheet(page: RenderedPage) {
  await page.user.upload(screen.getByLabelText("Excel File"), new File(["x"], "sales.xlsx"));
  await page.user.click(screen.getByTestId("button-parse"));
  await screen.findByText("Preview (1 items)");
}

async function importSheet(page: RenderedPage) {
  await page.user.click(screen.getByTestId("button-validate"));
  await screen.findByText("Validation passed");
  await page.user.click(screen.getByTestId("button-import"));
}

/** The receipt the Print button sends to the printer; it is laid out in the page, hidden. */
function printedReceipt() {
  const title = screen.getByText("POS INVOICE");
  return within(title.parentElement ?? document.body);
}

describe("POS import in Kwacha", () => {
  const rate = (value: unknown) => (api: Parameters<NonNullable<RenderPageOptions["api"]>>[0]) =>
    api.get("/api/exchange-rates/latest", value as object);

  it("posts USD prices at the dated rate and prints the Kwacha amounts of the sheet", async () => {
    const page = openImport({
      currency: ZMW,
      api: (api) => {
        rate({ rate: "20.8" })(api);
        api.post("/api/pos-import/import", {
          itemsCount: 1,
          totalSales: "60.00",
          voucher: { currency: "ZMW", exchangeRate: "20.8", description: "Market day" },
        });
      },
    });
    await parseSheet(page);
    await choose(page, "Location", SHOP.name);
    await page.user.click(screen.getByTestId("select-cash-account"));
    await page.user.click(await screen.findByRole("option", { name: CASH.name }));
    await importSheet(page);
    await waitFor(() => expect(page.sent("POST", "/api/pos-import/import")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos-import/import")[0]).toMatchObject({
      currency: "ZMW",
      exchangeRate: "20.8",
      items: [{ ...LINE, rate: "30.000000", originalCurrencyRate: "624" }],
    });
    await screen.findByRole("alertdialog", { name: "Import Successful" });
    const receipt = printedReceipt();
    expect(receipt.getByText(/\$1 =/)).toHaveTextContent("$1 = 20.8 ZMW");
    const line = receipt.getByText("Rice 25kg").closest("tr");
    expect(line).toHaveTextContent(/Rice 25kg2K\s*624K\s*1,248/);
    expect(receipt.getByText("Market day")).toBeInTheDocument();
  });

  it("stops the import when the sale date has no approved rate", async () => {
    const page = openImport({ currency: ZMW, api: rate(respond(404, { message: "No rate" })) });
    await parseSheet(page);
    await choose(page, "Location", SHOP.name);
    await page.user.click(screen.getByTestId("select-cash-account"));
    await page.user.click(await screen.findByRole("option", { name: CASH.name }));
    await importSheet(page);
    expect(await screen.findByText("Exchange rate required")).toBeInTheDocument();
    expect(page.sent("POST", "/api/pos-import/import")).toEqual([]);
  });
});

describe("POS import targets and files", () => {
  const downloads = captureDownloads();

  it("validates only once the shop and the account to settle to are chosen", async () => {
    const page = openImport();
    await parseSheet(page);
    const validate = screen.getByTestId("button-validate");
    expect(validate).toBeDisabled();
    await choose(page, "Location", SHOP.name);
    expect(validate).toBeDisabled();
    await page.user.click(screen.getByRole("switch", { name: "Credit Sale" }));
    expect(validate).toBeDisabled();
    await choose(page, "Customer", "Ahmed Traders");
    expect(validate).toBeEnabled();
  });

  it("does not upload a sheet while offline", async () => {
    const page = openImport();
    await page.user.upload(screen.getByLabelText("Excel File"), new File(["x"], "sales.xlsx"));
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    fireEvent.click(screen.getByTestId("button-parse"));
    expect(await screen.findByText("Not available offline")).toBeInTheDocument();
    expect(page.sent("POST", "/api/pos-import/parse")).toEqual([]);
    vi.restoreAllMocks();
  });

  it("downloads the template, or says why it could not", async () => {
    const page = openImport({ api: (api) => api.get("/api/pos-import/template", respond(200, XLSX_BYTES)) });
    const button = screen.getByRole("button", { name: /template/i });
    await page.user.click(button);
    await waitFor(() => expect(downloads.files).toHaveLength(1));
    expect(downloads.files[0].name).toBe("pos_import_template.xlsx");
    page.api.get("/api/pos-import/template", respond(500, { message: "Template missing" }));
    await page.user.click(button);
    expect(await screen.findByText("Template download failed")).toBeInTheDocument();
  });

  it("reports a refused credit import and prints the customer on an accepted one", async () => {
    const page = openImport({
      api: (api) => api.post("/api/credit-sales-import/import", respond(409, { message: "Credit limit reached" })),
    });
    await page.user.click(screen.getByRole("switch", { name: "Credit Sale" }));
    await parseSheet(page);
    await choose(page, "Location", SHOP.name);
    await choose(page, "Customer", "Ahmed Traders");
    await importSheet(page);
    expect(await screen.findByText("Credit Import error")).toBeInTheDocument();
    expect(screen.getByText("Credit limit reached")).toBeInTheDocument();

    page.api.post("/api/credit-sales-import/import", { itemsCount: 1, totalSales: "1248.00", customerName: "Ahmed" });
    await page.user.click(screen.getByTestId("button-import"));
    await screen.findByRole("alertdialog", { name: "Import Successful" });
    const receipt = printedReceipt();
    expect(receipt.getByText("CREDIT SALE")).toBeInTheDocument();
    expect(receipt.getByText("Customer: Ahmed Traders")).toBeInTheDocument();
    expect(receipt.queryByText(/\$1 =/)).toBeNull();
  });
});
