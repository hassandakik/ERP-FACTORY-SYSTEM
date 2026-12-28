/**
 * Retail sales history search: nothing is fetched until Search, the submitted
 * filters are sent as typed, each sale shows its paid lines, discounts, tax and
 * total, and empty / failed searches say so.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { SEARCH_URL, SALE, WALK_IN, openHistory, salesPage, searches } from "./retail-history-page";

const mocks = vi.hoisted(() => ({
  downloadFromUrl: vi.fn<(url: string, options?: { fileName: string }) => Promise<undefined>>(async () => undefined),
}));
vi.mock("@/lib/exportFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/exportFile")>()),
  downloadFromUrl: mocks.downloadFromUrl,
}));

describe("Retail sales history — search", () => {
  beforeEach(() => mocks.downloadFromUrl.mockClear());

  it("waits for a search before asking for sales, and cannot export yet", async () => {
    const page = openHistory();
    expect(await screen.findByRole("heading", { name: "Sales & customer history" })).toBeInTheDocument();
    expect(screen.getByTestId("retail-history-export")).toBeDisabled();
    expect(screen.queryByTestId("retail-history-sale")).toBeNull();
    expect(searches(page)).toEqual([]);
  });

  it("sends the submitted receipt, item, barcode and location filters", async () => {
    const page = openHistory();
    await page.user.type(await screen.findByTestId("retail-history-receipt"), "R-001001");
    await page.user.type(screen.getByPlaceholderText("Search items..."), "linen");
    await page.user.type(screen.getByLabelText("Barcode"), "ZR-0001");
    await page.user.click(screen.getByRole("combobox", { name: "Location" }));
    await page.user.click(await screen.findByRole("option", { name: "Downtown Store" }));
    expect(searches(page)).toEqual([]);
    await page.user.click(screen.getByTestId("retail-history-search"));
    await waitFor(() => expect(searches(page)).toHaveLength(1));
    expect(searches(page)[0]).toEqual({
      receipt: "R-001001",
      search: "linen",
      barcode: "ZR-0001",
      locationId: "4",
      timeZone: "UTC",
      page: "1",
      pageSize: "25",
    });

    await page.user.click(screen.getByTestId("retail-history-export"));
    await waitFor(() => expect(mocks.downloadFromUrl).toHaveBeenCalledTimes(1));
    const [url] = mocks.downloadFromUrl.mock.calls[0];
    const exported = new URL(url, "https://fixture.invalid");
    expect(exported.pathname).toBe("/api/pos/retail/sales/export.csv");
    expect(Object.fromEntries(exported.searchParams)).toEqual({
      receipt: "R-001001",
      search: "linen",
      barcode: "ZR-0001",
      locationId: "4",
      timeZone: "UTC",
    });
  });

  it("shows each sale's lines, discounts, tax and total", async () => {
    const page = openHistory();
    await page.user.click(await screen.findByTestId("retail-history-search"));
    const [sale, walkIn] = await screen.findAllByTestId("retail-history-sale");
    expect(within(sale).getByText("Sale #1001")).toBeInTheDocument();
    expect(within(sale).getByText("Amina Diallo")).toBeInTheDocument();
    expect(within(sale).getByText("Approved by Manager Ama")).toBeInTheDocument();
    const [shirt, socks] = within(sale).getAllByTestId("retail-sold-item");
    expect(shirt).toHaveTextContent(
      "Zara · Linen ShirtBlue · MLS-1 · ZR-0001 · LS-MReturned: 1Qty2Rate (incl. tax)23.00-2.00 discountTotal44.00"
    );
    expect(socks).toHaveTextContent("SocksSK-1 · ZR-0009Qty1Rate (incl. tax)10.00Total10.00");
    expect(within(sale).getByText("Total quantity").parentElement).toHaveTextContent("Total quantity3");
    expect(within(sale).getByText("Subtotal").parentElement).toHaveTextContent("Subtotal58.00");
    expect(within(sale).getByText("Discount · Loyalty").parentElement).toHaveTextContent("-6.00");
    expect(within(sale).getByText("VAT").parentElement).toHaveTextContent("VAT6.00");
    expect(within(sale).getByText("Sale total").parentElement).toHaveTextContent("Sale total50.00");

    expect(within(walkIn).getByText("Walk-in")).toBeInTheDocument();
    expect(within(walkIn).getByText("No item details are available.")).toBeInTheDocument();
    expect(within(walkIn).getByText("Subtotal").parentElement).toHaveTextContent("Subtotal12.50");
    expect(within(walkIn).queryByText(/Discount/)).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("says when no sale matches", async () => {
    const page = openHistory({ api: (api) => api.get(SEARCH_URL, salesPage([])) });
    await page.user.click(await screen.findByTestId("retail-history-search"));
    expect(await screen.findByText("No sales match those filters.")).toBeInTheDocument();
  });

  it("offers a retry when the search fails", async () => {
    const page = openHistory({ api: (api) => api.get(SEARCH_URL, respond(500, { message: "Search unavailable" })) });
    await page.user.click(await screen.findByTestId("retail-history-search"));
    const retry = await screen.findByRole("button", { name: "Try again" });
    page.api.get(SEARCH_URL, salesPage([]));
    await page.user.click(retry);
    expect(await screen.findByText("No sales match those filters.")).toBeInTheDocument();
    expect(searches(page).length).toBeGreaterThanOrEqual(2);
  });

  it("adds each page of the complete authorized result set", async () => {
    const page = openHistory({
      api: (api) =>
        api.get(SEARCH_URL, ({ query }) =>
          query.get("page") === "2"
            ? salesPage([WALK_IN], { total: 26, page: 2, totalPages: 2 })
            : salesPage([SALE], { total: 26, page: 1, totalPages: 2 })
        ),
    });
    await page.user.click(await screen.findByTestId("retail-history-search"));
    expect(await screen.findByText("Sale #1001")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Sale #1002")).toBeInTheDocument();
    expect(screen.getByText("Sale #1001")).toBeInTheDocument();
    expect(searches(page).at(-1)).toMatchObject({ page: "2", pageSize: "25" });
  });

  it("applies the same server-side sale headers on desktop and phone", async () => {
    const page = openHistory({
      api: (api) =>
        api.get(SEARCH_URL, ({ query }) => {
          if (query.get("headerField")) return { values: ["1001", "1002"], nextOffset: null };
          return query.get("headerFilters") ? salesPage([SALE]) : salesPage();
        }),
    });
    await page.user.click(await screen.findByTestId("retail-history-search"));
    for (const field of ["receipt", "date", "customer", "status"])
      expect(screen.getByTestId(`retail-history-column-${field}`)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("retail-history-column-receipt"));
    const picker = await screen.findByRole("dialog", { name: "Receipt column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(picker).getByRole("checkbox", { name: "1001" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(searches(page).at(-1)?.headerFilters).toContain('"receipt"'));
    expect(await screen.findByText("Sale #1001")).toBeInTheDocument();
    expect(screen.queryByText("Sale #1002")).toBeNull();

    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    expect(screen.getByRole("toolbar", { name: "Sales history column controls" })).toBeInTheDocument();
    expect(screen.getByTestId("retail-history-column-receipt")).toHaveAccessibleName(/filtered/);
  });

  it("hides the export from users without the Excel export permission", async () => {
    openHistory({ role: "Normal User", permissions: { exp_excel: false } });
    await screen.findByTestId("retail-history-search");
    expect(screen.queryByTestId("retail-history-export")).toBeNull();
  });

  it("shows nothing for a company that is not a retail company", async () => {
    const page = openHistory({ company: { companyType: "erp" } });
    await waitFor(() => expect(screen.queryByText("Sales & customer history")).toBeNull());
    expect(page.api.callsTo("GET", "/api/locations")).toEqual([]);
  });
});
