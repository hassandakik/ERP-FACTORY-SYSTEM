/** Importing opening stock, prices and item names from spreadsheets. */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CombinedImportDialog } from "@/components/CombinedImportDialog";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { pick } from "../pickers";
import { spreadsheet } from "../spreadsheets";

const PRICES = "/api/stock-items/bulk-update-prices";
const OPENING = "/api/stock-items/import-opening-balances";
const NAMES = "/api/stock-items/update-names-by-code";

function renderImport(options: RenderPageOptions = {}) {
  const onOpenChange = vi.fn();
  const page = renderPage(<CombinedImportDialog open onOpenChange={onOpenChange} />, {
    ...options,
    api: (api) => {
      api.get("/api/locations", [{ id: 5, name: "Warehouse" }]);
      api.get("/api/stock-items/light", [
        { code: "A1", name: "Shirts" },
        { code: "B2", name: "Shoes" },
      ]);
      api.post(PRICES, { message: "2 prices updated", updated: 2, notFound: 0 });
      api.post(OPENING, { message: "1 opening balance imported" });
      api.post(NAMES, { message: "1 name updated", updated: 1, unchanged: 1, notFound: 1, notFoundCodes: ["Z9"] });
      options.api?.(api);
    },
  });
  const tab = (name: string) => page.user.click(screen.getByRole("tab", { name }));
  return { page, onOpenChange, tab };
}
type Page = ReturnType<typeof renderImport>["page"];
const upload = async (page: Page, testId: string, rows: Array<Record<string, unknown>>) =>
  page.user.upload(screen.getByTestId(testId), await spreadsheet("data.xlsx", rows));

describe("Opening stock", () => {
  it("sends every row that has a barcode and closes", async () => {
    const { page, onOpenChange } = renderImport();
    expect(screen.getByTestId("button-confirm-opening-import")).toBeDisabled();
    await upload(page, "input-import-opening-file", [
      { Barcode: "A1", Qty: 10, Rate: 2.5, "Total Value": 25 },
      { Barcode: "", Qty: 99, Rate: 1, "Total Value": 99 },
      { Barcode: "B2" },
    ]);
    await page.user.click(screen.getByTestId("button-confirm-opening-import"));
    expect(await screen.findByText("1 opening balance imported")).toBeInTheDocument();
    expect(page.sent("POST", OPENING)).toEqual([
      {
        openingBalances: [
          { barcode: "A1", openingQty: "10", openingRate: "2.5", openingValue: "25" },
          { barcode: "B2", openingQty: "0", openingRate: "0", openingValue: "0" },
        ],
      },
    ]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("sends nothing for an empty, unreadable or barcode-less file, and keeps the dialog on a refusal", async () => {
    const { page, onOpenChange } = renderImport({
      api: (api) => api.post(OPENING, respond(409, { message: "Period is locked" })),
    });
    const go = () => page.user.click(screen.getByTestId("button-confirm-opening-import"));
    await upload(page, "input-import-opening-file", []);
    await go();
    expect(await screen.findByText("No data found in file")).toBeInTheDocument();
    await upload(page, "input-import-opening-file", [{ Barcode: " ", Qty: 1 }]);
    await go();
    expect(await screen.findByText("No valid barcode entries found")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await upload(page, "input-import-opening-file", [{ Barcode: "A1", Qty: 1 }]);
    await go();
    expect(await screen.findByText("Period is locked")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("button-confirm-opening-import")).toBeEnabled());
    expect(onOpenChange).not.toHaveBeenCalled();
    await page.user.click(screen.getByTestId("button-cancel-opening-import"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("Prices", () => {
  it("needs a location, then sends prices for it without turning a blank price into zero", async () => {
    const { page, tab } = renderImport();
    await tab("Prices");
    await upload(page, "input-import-prices-file", [
      { "Barcode (Item Code)": "A1", "Selling Price": 12.5 },
      { "Barcode (Item Code)": "B2" },
      { "Barcode (Item Code)": "C3", "Selling Price": 0 },
      { "Selling Price": 7 },
    ]);
    await page.user.click(screen.getByTestId("button-confirm-prices-import"));
    expect(await screen.findByText("Please select a location")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await pick(page, "Location", "Warehouse");
    await page.user.click(screen.getByTestId("button-confirm-prices-import"));
    expect(await screen.findByText("2 prices updated")).toBeInTheDocument();
    // The server leaves an item's price alone when the price is blank.
    expect(page.sent("POST", PRICES)).toEqual([
      {
        prices: [
          { barcode: "A1", sellingPrice: "12.5", locationId: 5 },
          { barcode: "B2", sellingPrice: "", locationId: 5 },
          { barcode: "C3", sellingPrice: "0", locationId: 5 },
        ],
      },
    ]);
    await waitFor(() => expect(screen.getByTestId("button-confirm-prices-import")).toBeDisabled());
  });

  it("reports empty files, files without barcodes, no matches and a refusal", async () => {
    let answer: object = { message: "No matching items", updated: 0, notFound: 1 };
    const { page, tab, onOpenChange } = renderImport({ api: (api) => api.post(PRICES, () => answer) });
    await tab("Prices");
    await pick(page, "Location", "Warehouse");
    const go = () => page.user.click(screen.getByTestId("button-confirm-prices-import"));
    await upload(page, "input-import-prices-file", []);
    await go();
    expect(await screen.findByText("No data found in file")).toBeInTheDocument();
    await upload(page, "input-import-prices-file", [{ Item: "A1" }]);
    await go();
    expect(await screen.findByText("No valid barcode entries found")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await upload(page, "input-import-prices-file", [{ Barcode: "Z9", "Selling Price": 1 }]);
    await go();
    expect(await screen.findByText("No Items Updated")).toBeInTheDocument();
    answer = respond(400, { message: "Too many rows" });
    await upload(page, "input-import-prices-file", [{ Barcode: "A1", "Selling Price": 1 }]);
    await go();
    expect(await screen.findByText("Too many rows")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-prices-import"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("Item names", () => {
  const row = (code: string, name: string) => ({ Code: code, "New Name": name });

  it("previews the changes and renames only the items that differ", async () => {
    const { page, tab } = renderImport({ company: { companyType: "properties" } });
    await tab("Items / Names");
    expect(screen.getByRole("link")).toHaveAttribute("href", "/properties/import-stock-items");
    await waitFor(() => expect(screen.getByTestId("input-update-stock-names-file")).toBeEnabled());
    await upload(page, "input-update-stock-names-file", [
      row("a1", "Shirts Grade A"),
      row("B2", "Shoes"),
      row("Z9", "?"),
    ]);
    expect(await screen.findByText(/1 name change ready to apply; 1 missing code will be ignored/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Apply 1 Name Changes" }));
    expect((await screen.findAllByText("1 name updated")).length).toBeGreaterThan(0);
    expect(page.sent("POST", NAMES)).toEqual([{ rows: [{ code: "a1", newName: "Shirts Grade A" }] }]);
  });

  it("blocks duplicate or incomplete rows, and shows a refusal", async () => {
    const { page, tab } = renderImport({ api: (api) => api.post(NAMES, respond(409, { message: "Name in use" })) });
    await tab("Items / Names");
    await waitFor(() => expect(screen.getByTestId("input-update-stock-names-file")).toBeEnabled());
    const file = "input-update-stock-names-file";
    await upload(page, file, [row("A1", "X"), row("a1", "Y"), row("B2", "Boots"), row("", "No code")]);
    expect(await screen.findByRole("button", { name: "Apply 1 Name Changes" })).toBeDisabled();
    await upload(page, file, [{ Reference: "A1" }]);
    expect(await screen.findByText('Expected columns "Code" and "New Name"')).toBeInTheDocument();
    await upload(page, file, []);
    expect(await screen.findByText("The file has no data rows")).toBeInTheDocument();
    await upload(page, file, [row("B2", "Boots")]);
    await page.user.click(await screen.findByRole("button", { name: "Apply 1 Name Changes" }));
    expect(await screen.findByText("Name in use")).toBeInTheDocument();
  });
});

describe("Templates", () => {
  const downloads: string[] = [];
  afterEach(() => {
    vi.restoreAllMocks();
    downloads.length = 0;
  });

  it("downloads one template per tab", async () => {
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    URL.createObjectURL ??= () => "";
    URL.revokeObjectURL ??= () => undefined;
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:template");
    vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);
    const { page, tab } = renderImport();
    await page.user.click(screen.getByTestId("button-download-opening-template"));
    await waitFor(() => expect(downloads).toEqual(["opening_balances_template.xlsx"]));
    await tab("Prices");
    await page.user.click(screen.getByTestId("button-download-prices-template"));
    await waitFor(() => expect(downloads).toHaveLength(2));
    await tab("Items / Names");
    await page.user.click(screen.getByTestId("button-download-stock-name-template"));
    await waitFor(() =>
      expect(downloads.slice(1)).toEqual(["selling_prices_template.xlsx", "stock_item_name_update_template.xlsx"])
    );
  });
});
