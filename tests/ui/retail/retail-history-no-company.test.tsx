/**
 * Retail sales history edge cases: with no company selected the page shows
 * nothing and asks for nothing, and a browser that reports no time zone has its
 * search sent in UTC.
 */
import { screen, waitFor } from "@testing-library/react";
import { CompanyContext } from "@/contexts/CompanyContext";
import RetailSalesHistory from "@/pages/retail/RetailSalesHistory";
import { renderPage } from "../pageHarness";
import { SEARCH_URL, openHistory, salesPage, searches } from "./retail-history-page";

describe("Retail sales history — no company and no time zone", () => {
  afterEach(() => vi.restoreAllMocks());

  it("renders nothing and loads nothing before a company is selected", async () => {
    const page = renderPage(
      <CompanyContext.Provider
        value={{
          selectedCompany: null,
          companies: [],
          isLoading: false,
          isCheckingCompanySession: false,
          error: null,
          selectCompany: async () => true,
        }}
      >
        <RetailSalesHistory />
      </CompanyContext.Provider>,
      {
        route: "/retail/history",
        api: (api) => {
          api.get("/api/locations", []);
          api.get(SEARCH_URL, salesPage());
        },
      }
    );
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Sales & customer history" })).toBeNull());
    expect(page.api.callsTo("GET", "/api/locations")).toEqual([]);
    expect(searches(page)).toEqual([]);
  });

  it("searches in UTC when the browser reports no time zone", async () => {
    const resolved = Intl.DateTimeFormat.prototype.resolvedOptions;
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...resolved.call(this), timeZone: "" };
    });
    const page = openHistory();
    await page.user.type(await screen.findByTestId("retail-history-receipt"), "R-001001");
    await page.user.click(screen.getByTestId("retail-history-search"));
    await waitFor(() => expect(searches(page)).toHaveLength(1));
    expect(searches(page)[0]).toMatchObject({ receipt: "R-001001", timeZone: "UTC", page: "1" });
  });
});
