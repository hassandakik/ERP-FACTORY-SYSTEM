import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import StockQuery from "@/pages/StockQuery";
import { renderPage } from "../pageHarness";

const URL = "/api/stock-query/directory";
const rows = [
  { id: 1, code: "BALE-A", name: "Alpha Bale", active: true },
  { id: 2, code: "BALE-Z", name: "Zulu Bale", active: false },
];

function open(companyType: "erp" | "properties" = "erp", directoryOnly = false) {
  return renderPage(<StockQuery directoryOnly={directoryOnly} />, {
    route: companyType === "properties" ? "/properties/stock?tab=query" : "/stock?tab=query",
    company: { id: 9, companyType },
    api: (api) => {
      api.get("/api/stock-items/:id/details", {
        inventoryLocations: [
          { locationId: 3, locationName: "Warehouse", quantity: 12, averageRate: 5, totalValue: 60 },
        ],
        purchases: [],
        sales: [],
      });
      api.get(URL, ({ query }) => {
        if (query.has("headerField")) return { values: ["Active", "Inactive"], nextOffset: null };
        return { data: rows, page: 1, pageSize: 100, total: 2, totalPages: 1 };
      });
    },
  });
}

describe("Stock Query redacted directory", () => {
  it("shares server header state across the desktop table and phone cards", async () => {
    const page = open();
    await screen.findAllByText("Alpha Bale");
    expect(screen.getAllByTestId("row-stock-item-1")).toHaveLength(2);
    await page.user.click(screen.getByTestId("stock-query-toolbar-status"));
    const picker = await screen.findByRole("dialog", { name: "Status column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(picker).getByRole("checkbox", { name: "Inactive" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    await waitFor(() => {
      const call = defined(
        page.api
          .callsTo("GET", URL)
          .filter(({ query }) => !query.has("headerField"))
          .at(-1),
        "...=> !query.has('headerField')) .at(-1)"
      );
      expect(JSON.parse(call.query.get("headerFilters") ?? "{}")).toMatchObject({
        filters: { status: { mode: "include", values: ["Inactive"] } },
      });
      expect(call.query.get("page")).toBe("1");
    });
  });

  it("keeps the reviewed directory usable without linking to restricted financial details", async () => {
    const page = open("erp", true);
    await page.user.click((await screen.findAllByText("Alpha Bale"))[0]);
    expect(page.path()).toBe("/stock?tab=query");
    expect(screen.getByText("Stock item directory")).toBeInTheDocument();
  });

  it("opens the company-scoped ERP and Properties drilldown routes", async () => {
    const erp = open();
    await erp.user.click((await screen.findAllByText("Alpha Bale"))[0]);
    // A computer shows the details beside the list; the item's own page is one click further.
    expect(erp.path()).toBe("/stock?tab=query");
    expect(await screen.findByRole("cell", { name: "Warehouse" })).toBeInTheDocument();
    await erp.user.click(screen.getByTestId("button-view-stock-item"));
    expect(erp.path()).toBe("/stock-query/1");
    erp.unmount();

    const properties = open("properties");
    await properties.user.click((await screen.findAllByText("Alpha Bale"))[0]);
    await properties.user.click(await screen.findByTestId("button-view-stock-item"));
    expect(properties.path()).toBe("/properties/stock-query/1");
  });
});
