/** Stock item detail: the period each quick choice asks the server for, on a month's last day. */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StockItemDetail from "@/pages/StockItemDetail";
import { renderPage } from "../pageHarness";

const DETAILS = "/api/stock-items/11/details";
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 2, 31, 12));
});
afterEach(() => vi.useRealTimers());

describe("stock item periods", () => {
  it.each([
    ["Yesterday", "2026-03-30", "2026-03-30"],
    ["This Month", "2026-03-01", "2026-03-31"],
    // February has no 31st: the month before starts on its last day, not on 3 March.
    ["Last 1 Month", "2026-02-28", "2026-03-31"],
    ["Last 6 Months", "2025-09-30", "2026-03-31"],
    ["This Year", "2026-01-01", "2026-03-31"],
  ])("%s asks for %s to %s", async (choice, from, to) => {
    const page = renderPage(<StockItemDetail />, {
      route: "/stock-query/11",
      api: (api) => {
        api.get("/api/stock-items/light", [{ id: 11, code: "A1", name: "Apple", uom: "BL", active: true }]);
        api.get(DETAILS, { purchases: [], sales: [], inventoryLocations: [] });
      },
    });
    await screen.findByRole("heading", { name: "Apple" });
    await page.user.click(screen.getByTestId("button-date-preset"));
    await page.user.click(await screen.findByRole("menuitem", { name: choice }));
    await waitFor(() => {
      const query = page.api.callsTo("GET", DETAILS).at(-1)?.query;
      expect([query?.get("from"), query?.get("to")]).toEqual([from, to]);
    });
  });

  it.each([
    ["/properties/stock-query/11?from=daybook", "/properties/daybook"],
    ["/properties/stock-query/11", "/properties/stock?tab=query"],
    ["/stock-query/11?from=pos-daybook", "/pos-daybook"],
    ["/stock-query/11?from=daybook", "/daybook"],
  ])("Escape from %s returns to %s", async (route, back) => {
    const page = renderPage(<StockItemDetail />, {
      route,
      api: (api) => {
        api.get("/api/stock-items/light", [{ id: 11, code: "A1", name: "Apple", uom: "BL", active: true }]);
        api.get(DETAILS, { purchases: [], sales: [], inventoryLocations: [] });
      },
    });
    await screen.findByRole("heading", { name: "Apple" });
    await page.user.keyboard("{Escape}");
    expect(page.path()).toBe(back);
  });
});
