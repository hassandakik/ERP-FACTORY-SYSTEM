/**
 * Variant reports (Retail dashboard): stock and sales per exact variant, the
 * filters sent to the server, the figures shown per row and the CSV export of
 * the same filtered report.
 */
import { defined } from "@shared/defined";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { formatDate } from "@/lib/format/dates";
import { RETAIL_VARIANT_REPORT_DEFAULT_LIMIT } from "@shared/retailVariantReportLimit";
import { RetailVariantReports } from "@/pages/retail/RetailVariantReports";
import type { SalesRow, StockRow } from "@/pages/retail/RetailVariantReportsParts";
import type { FakeApi } from "../fakeApi";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

const mocks = vi.hoisted(() => ({
  downloadFromUrl: vi.fn<(url: string, options: { fileName: string }) => Promise<undefined>>(async () => undefined),
}));
vi.mock("@/lib/exportFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/exportFile")>()),
  downloadFromUrl: mocks.downloadFromUrl,
}));

const STOCK_URL = "/api/retail/reporting/stock";
const SALES_URL = "/api/retail/reporting/variant-sales";

const stock: StockRow[] = [
  {
    variantId: 50,
    brand: "Zara",
    style: "Linen Shirt",
    color: "Blue",
    size: "M",
    barcode: "ZR-0001",
    sku: "LS-M",
    quantity: 12,
    lowStockThreshold: 3,
    stockValue: 1250.5,
    locations: "Downtown Store: 12",
    lastSaleAt: "2026-11-30T10:00:00Z",
  },
  {
    variantId: 51,
    brand: "Zara",
    style: "Denim Skirt",
    color: "Black",
    size: "S",
    barcode: "ZR-0002",
    sku: null,
    quantity: 0,
    lowStockThreshold: 3,
    stockValue: 0,
    locations: "",
    lastSaleAt: null,
  },
];
const sales: SalesRow[] = [
  {
    variantId: 50,
    brand: "Zara",
    style: "Linen Shirt",
    color: "Blue",
    size: "M",
    barcode: "ZR-0001",
    sku: "LS-M",
    soldQuantity: 10,
    returnedQuantity: 2,
    netQuantity: 8,
    netRevenue: 320,
    netCost: 140,
    profit: 180,
  },
];

function openReports(options: RenderPageOptions = {}): RenderedPage {
  return renderPage(<RetailVariantReports companyKey={1} />, {
    ...options,
    company: { companyType: "retail" },
    api: (api: FakeApi) => {
      api.get("/api/retail/brands", [{ id: 3, name: "Zara" }]);
      api.get("/api/locations", [
        { id: 0, name: "All" },
        { id: 4, name: "Downtown Store" },
        { id: 5, name: "Old", active: false },
      ]);
      api.get("/api/retail/catalog-facets", { colors: ["Blue", "Black"], sizes: ["M", "S"] });
      api.get(STOCK_URL, stock);
      api.get(SALES_URL, sales);
      options.api?.(api);
    },
  });
}

function lastQuery(page: RenderedPage, url: string) {
  return Object.fromEntries(defined(page.api.callsTo("GET", url).at(-1), "page.api.callsTo('GET', url).at(-1)").query);
}

async function choose(page: RenderedPage, label: string, option: string) {
  await page.user.click(screen.getByRole("combobox", { name: label }));
  await page.user.click(await screen.findByRole("option", { name: option }));
}

describe("Retail variant reports", () => {
  beforeEach(() => mocks.downloadFromUrl.mockClear());

  it("lists stock per variant with quantity, locations and stock value", async () => {
    openReports();
    const table = await screen.findByTestId("stock-report");
    expect(
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.textContent)
    ).toEqual([
      `ZaraLinen ShirtBlueMZR-0001LS-M12Downtown Store: 121,250.50${formatDate("2026-11-30T10:00:00Z")}`,
      "ZaraDenim SkirtBlackSZR-0002—0—0.00—",
    ]);
  });

  it("sends the chosen brand, color, size, location, status and search", async () => {
    const page = openReports();
    await screen.findByTestId("stock-report");
    expect(lastQuery(page, STOCK_URL)).toEqual({ status: "all" });
    await choose(page, "Brand", "Zara");
    await choose(page, "Color", "Blue");
    await choose(page, "Size", "M");
    await choose(page, "Location", "Downtown Store");
    expect(screen.queryByRole("option", { name: "Old" })).toBeNull();
    await choose(page, "Stock status", "Low stock");
    await page.user.type(screen.getByPlaceholderText("Style, brand, barcode or SKU…"), " linen ");
    await waitFor(() =>
      expect(lastQuery(page, STOCK_URL)).toEqual({
        search: "linen",
        brandId: "3",
        color: "Blue",
        size: "M",
        locationId: "4",
        status: "low",
      })
    );
    await choose(page, "Brand", "All brands");
    await waitFor(() => expect(lastQuery(page, STOCK_URL).brandId).toBeUndefined());
  });

  it("shows sold, returned and net quantities with revenue and profit for the period", async () => {
    const page = openReports();
    await screen.findByTestId("stock-report");
    await page.user.click(screen.getByRole("button", { name: "Sales by variant" }));
    const table = await screen.findByTestId("sales-report");
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent("ZaraLinen ShirtBlueMZR-00011028320.00180.00");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-30" } });
    fireEvent.click(screen.getByTestId("button-prev-day"));
    expect(screen.getByLabelText("From")).not.toHaveValue("2026-11-01");
    fireEvent.click(screen.getByTestId("button-next-day"));
    expect(screen.getByLabelText("From")).toHaveValue("2026-11-01");
    expect(screen.getByLabelText("To")).toHaveValue("2026-11-30");
    await waitFor(() =>
      expect(lastQuery(page, SALES_URL)).toEqual({
        from: new Date("2026-11-01T00:00:00").toISOString(),
        to: new Date("2026-11-30T23:59:59.999").toISOString(),
      })
    );
    expect(screen.queryByRole("combobox", { name: "Stock status" })).toBeNull();
  });

  it("says when no variant matches, and while the report loads", async () => {
    const page = openReports({
      api: (api) => api.get(STOCK_URL, []).get(SALES_URL, () => new Promise(() => undefined)),
    });
    expect(await screen.findByText("No rows for these filters.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Sales by variant" }));
    expect(await screen.findByText("Loading report…")).toBeInTheDocument();
  });

  it("exports the filtered report as CSV, and explains a failed export", async () => {
    const page = openReports();
    await screen.findByTestId("stock-report");
    await choose(page, "Stock status", "Out of stock");
    await page.user.click(screen.getByRole("button", { name: "Export CSV" }));
    await waitFor(() => expect(mocks.downloadFromUrl).toHaveBeenCalledTimes(1));
    expect(mocks.downloadFromUrl).toHaveBeenCalledWith(`${STOCK_URL}?status=out&format=csv`, {
      fileName: expect.stringMatching(/^variant-stock-report.*\.csv$/),
    });

    await page.user.click(screen.getByRole("button", { name: "Sales by variant" }));
    await screen.findByTestId("sales-report");
    mocks.downloadFromUrl.mockRejectedValueOnce(new Error("Export timed out"));
    await page.user.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    expect(screen.getByText("Export timed out")).toBeInTheDocument();
    const [url, options] = mocks.downloadFromUrl.mock.calls[1];
    expect(url).toMatch(new RegExp(`^${SALES_URL}\\?from=.+&to=.+&format=csv$`));
    expect(options.fileName).toMatch(/^variant-sales-report.*\.csv$/);
  });

  it("asks to try again when an export fails without an error message", async () => {
    const page = openReports();
    await screen.findByTestId("stock-report");
    mocks.downloadFromUrl.mockRejectedValueOnce("offline");
    await page.user.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    expect(screen.getByText("Please try again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeEnabled();
  });

  it("sends stock column rules to the server, keeps CSV on the toolbar scope, and clears rules on a toolbar change", async () => {
    const page = openReports({
      api: (api) =>
        api.get(STOCK_URL, ({ query }) => {
          if (query.get("headerField") === "color") return { values: ["Black", "Blue"], nextOffset: null };
          return query.get("headerFilters") ? [stock[0]] : stock;
        }),
    });
    await screen.findByTestId("stock-report");
    await page.user.click(screen.getByTestId("retail-variant-stock-desktop-color"));
    const picker = await screen.findByRole("dialog", { name: "Color column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "Blue" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(lastQuery(page, STOCK_URL).headerFilters).toBeTruthy());
    expect(await screen.findByText("Linen Shirt")).toBeInTheDocument();
    expect(screen.queryByText("Denim Skirt")).toBeNull();
    const sent = lastQuery(page, STOCK_URL);
    expect(JSON.parse(sent.headerFilters)).toMatchObject({ filters: { color: { mode: "include", values: ["Blue"] } } });
    expect(sent.timeZone).toBeTruthy();
    expect(sent.status).toBe("all");
    expect(screen.getByTestId("retail-variant-stock-filtered")).toBeInTheDocument();
    expect(screen.queryByTestId("retail-variant-stock-desktop-value")).toBeNull();

    await page.user.click(screen.getByRole("button", { name: "Export CSV" }));
    await waitFor(() =>
      expect(mocks.downloadFromUrl).toHaveBeenCalledWith(`${STOCK_URL}?status=all&format=csv`, expect.anything())
    );
    await choose(page, "Stock status", "Low stock");
    expect(await screen.findByText("Denim Skirt")).toBeInTheDocument();
    expect(screen.queryByTestId("retail-variant-stock-filtered")).toBeNull();
    expect(lastQuery(page, STOCK_URL).headerFilters).toBeUndefined();
  });

  it("keeps the column menus when the server finds no rows for the rules, and offers no money menus on sales", async () => {
    const page = openReports({
      api: (api) =>
        api.get(SALES_URL, ({ query }) => {
          if (query.get("headerField") === "style") return { values: ["Linen Shirt", "Skirt"], nextOffset: null };
          return query.get("headerFilters") ? [] : sales;
        }),
    });
    await screen.findByTestId("stock-report");
    await page.user.click(screen.getByRole("button", { name: "Sales by variant" }));
    await screen.findByTestId("sales-report");
    expect(screen.queryByTestId("retail-variant-sales-desktop-profit")).toBeNull();
    expect(screen.queryByTestId("retail-variant-sales-desktop-revenue")).toBeNull();
    await page.user.click(screen.getByTestId("retail-variant-sales-desktop-style"));
    const picker = await screen.findByRole("dialog", { name: "Style column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "Skirt" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("No rows match the column filters.")).toBeInTheDocument();
    expect(screen.queryByText("No rows for these filters.")).toBeNull();
    await page.user.click(within(screen.getByTestId("retail-variant-sales-filtered")).getByRole("button"));
    expect(await screen.findByText("Linen Shirt")).toBeInTheDocument();
  });

  it("keeps column filters usable when the report reaches its server cap", async () => {
    openReports({
      api: (api) =>
        api.get(
          STOCK_URL,
          Array.from({ length: RETAIL_VARIANT_REPORT_DEFAULT_LIMIT }, (_, i) => ({
            ...stock[0],
            variantId: i + 1,
            barcode: `CAP-${i + 1}`,
          }))
        ),
    });
    expect(await screen.findByTestId("retail-variant-stock-capped")).toHaveTextContent("first 2,000");
    expect(screen.getByTestId("retail-variant-stock-desktop-color")).toBeInTheDocument();
  });
});
