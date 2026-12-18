/**
 * Opening Stock Summary and its stock-group detail: group balances, grand
 * totals and their average rates, drilling into a group and an item's
 * inventory records, and the loading, empty and error states.
 */
import { vi } from "vitest";
import * as exportWorkbook from "@/lib/operationalExcelExport";
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import OpeningStockSummary from "@/pages/OpeningStockSummary";
import OpeningStockDetail from "@/pages/opening-stock-detail/OpeningStockDetail";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { emulateViewport } from "../viewport";
import { COTTON_DEBUG, OPENING_GROUP_ITEMS, OPENING_SUMMARY } from "./stockPeriodFixtures";

const SUMMARY_URL = "/api/reports/opening-stock-summary";
const ITEMS_URL = "/api/reports/opening-stock-summary/:groupId/items";

function openDetail(api?: RenderPageOptions["api"]) {
  return renderPage(<OpeningStockDetail />, {
    route: "/opening-stock/5?name=Fabrics",
    path: "/opening-stock/:groupId",
    api: (fake) => {
      fake.get(ITEMS_URL, OPENING_GROUP_ITEMS);
      fake.get("/api/debug/inventory/:id", COTTON_DEBUG);
      api?.(fake);
    },
  });
}

describe("Opening stock summary", () => {
  it("lists each group's opening and closing balance with grand totals", async () => {
    renderPage(<OpeningStockSummary />, {
      route: "/opening-stock",
      api: (api) => api.get(SUMMARY_URL, OPENING_SUMMARY),
    });
    const fabrics = await screen.findByTestId("row-stock-group-5");
    expect(fabrics).toHaveTextContent("Fabrics100.00 BL$ 10$ 1,00080.00 BL$ 12.50$ 1,000");
    // A zero opening balance shows blank rather than 0.
    expect(screen.getByTestId("row-stock-group-6")).toHaveTextContent(/^Yarn20\.00 BL\$ 5\$ 100$/);

    const total = defined(screen.getByText("Grand Total").parentElement, "getByText('Grand Total').parentElement");
    // Opening 1,000 / 100 = 10 per unit; closing 1,100 / 100 = 11 per unit.
    expect(total).toHaveTextContent("Grand Total100.00 BL$ 10$ 1,000100.00 BL$ 11$ 1,100");
  });

  it("shows the filtered-empty state without changing the report grand total", async () => {
    const page = renderPage(<OpeningStockSummary />, {
      route: "/opening-stock",
      api: (api) => api.get(SUMMARY_URL, OPENING_SUMMARY),
    });
    await screen.findByTestId("row-stock-group-5");
    await page.user.click(screen.getByTestId("opening-stock-groups-desktop-name"));
    const picker = await screen.findByRole("dialog", { name: "Particulars column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("No rows match the column filters")).toBeInTheDocument();
    expect(screen.getByText("Grand Total").parentElement).toHaveTextContent("100.00 BL$ 10$ 1,000100.00 BL$ 11$ 1,100");
    await page.user.click(within(screen.getByTestId("opening-stock-groups-filtered")).getByRole("button"));
    expect(await screen.findByTestId("row-stock-group-5")).toBeInTheDocument();
  });

  it("exports the full opening and closing balance columns and totals", async () => {
    const exported = vi.spyOn(exportWorkbook, "exportOperationalWorkbook").mockResolvedValue(undefined);
    try {
      const page = renderPage(<OpeningStockSummary />, {
        route: "/opening-stock",
        api: (api) => api.get(SUMMARY_URL, OPENING_SUMMARY),
      });
      await screen.findByTestId("row-stock-group-5");
      await page.user.click(screen.getByTestId("button-export-menu"));
      await page.user.click(await screen.findByTestId("export-option-excel"));
      await waitFor(() => expect(exported).toHaveBeenCalledTimes(1));
      expect(exported).toHaveBeenCalledWith(
        expect.objectContaining({
          sheets: [
            expect.objectContaining({
              rows: [
                { c0: "Fabrics", c1: 100, c2: 10, c3: 1000, c4: 80, c5: 12.5, c6: 1000 },
                { c0: "Yarn", c1: null, c2: null, c3: null, c4: 20, c5: 5, c6: 100 },
              ],
              footer: { c0: "Grand Total", c1: 100, c2: 10, c3: 1000, c4: 100, c5: 11, c6: 1100 },
            }),
          ],
        }),
      );
    } finally {
      exported.mockRestore();
    }
  });

  it("opens a group's items from its row", async () => {
    const page = renderPage(<OpeningStockSummary />, {
      route: "/opening-stock",
      api: (api) => api.get(SUMMARY_URL, OPENING_SUMMARY),
    });
    await page.user.click(await screen.findByTestId("row-stock-group-5"));
    expect(page.path()).toBe("/opening-stock/5?name=Fabrics");
  });

  it("says when there is no opening stock yet", async () => {
    renderPage(<OpeningStockSummary />, {
      route: "/opening-stock",
      api: (api) =>
        api.get(SUMMARY_URL, {
          stockGroups: [],
          grandTotal: { opening: { quantity: 0, value: 0 }, closing: { quantity: 0, value: 0 } },
        }),
    });
    expect(await screen.findByText("No opening stock data")).toBeInTheDocument();
    expect(screen.getByText("Grand Total").parentElement).toHaveTextContent(/^Grand Total0\.00 BL0\.00 BL$/);
  });

  it("offers a retry when the report cannot load", async () => {
    const page = renderPage(<OpeningStockSummary />, {
      route: "/opening-stock",
      api: (api) => api.get(SUMMARY_URL, respond(500, { message: "down" })),
    });
    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
    page.api.get(SUMMARY_URL, OPENING_SUMMARY);
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("row-stock-group-5")).toBeInTheDocument();
    expect(page.api.callsTo("GET", SUMMARY_URL)).toHaveLength(2);
  });
});

describe("Opening stock group detail", () => {
  it("shows each item's balances in its own unit with the group totals", async () => {
    renderPage(<OpeningStockDetail />, {
      route: "/opening-stock/5?name=Fabrics",
      path: "/opening-stock/:groupId",
      api: (api) => api.get(ITEMS_URL, OPENING_GROUP_ITEMS),
    });
    expect(await screen.findByTestId("row-stock-item-11")).toHaveTextContent(
      "Cotton Bale60.00 BL10.00$ 60050.00 BL12.00$ 600",
    );
    expect(screen.getByTestId("row-stock-item-12")).toHaveTextContent("Denim Roll0.0030.00 PCS13.50$ 405");
    expect(screen.getByText("Fabrics - Test Co")).toBeInTheDocument();
    // Closing rate 1,005 / 80 = 12.5625 → 12.56.
    expect(screen.getByText("Grand Total").parentElement).toHaveTextContent(
      "Grand Total60.00 BL10.00$ 60080.00 BL12.56$ 1,005",
    );
  });

  it("opens an item's inventory records from its card on a phone", async () => {
    emulateViewport(390);
    const page = openDetail();
    await page.user.click(await screen.findByRole("button", { name: "Cotton Bale" }));
    const dialog = await screen.findByRole("dialog", { name: "Inventory Details: Cotton Bale" });
    expect(await within(dialog).findByText("Inventory Records (2 active / 3 total)")).toBeInTheDocument();
  });

  it("opens an item's inventory records, active totals and the deleted-location reference", async () => {
    const page = openDetail();
    await page.user.click(await screen.findByTestId("row-stock-item-11"));
    const dialog = await screen.findByRole("dialog", { name: "Inventory Details: Cotton Bale" });
    expect(await within(dialog).findByText("Inventory Records (2 active / 3 total)")).toBeInTheDocument();
    expect(within(dialog).getByText("Active")).toBeInTheDocument();
    expect(within(dialog).getByText("INACTIVE")).toBeInTheDocument();
    expect(within(dialog).getByText("DELETED")).toBeInTheDocument();
    expect(within(dialog).getByRole("row", { name: /903 Old Depot DELETED 10 9\.00 \$ 90/ })).toBeInTheDocument();

    const active = defined(
      within(dialog).getByText("Active Locations Only (Closing Balance in Report)").parentElement,
      "...ng Balance in Report)').parentElement",
    );
    // 600 / 50 = 12 average rate.
    expect(active).toHaveTextContent("50.00Quantity12.00Avg Rate$ 600Value");
    const all = defined(
      within(dialog).getByText("All Records Including Deleted Locations (Old Incorrect Total)").parentElement,
      "...Old Incorrect Total)' ).parentElement",
    );
    expect(all).toHaveTextContent("60.00Quantity11.50Avg Rate$ 690Value");
    expect(page.api.callsTo("GET", "/api/debug/inventory/11")).toHaveLength(1);
  });

  it("never displays inventory records returned for another stock item", async () => {
    const page = openDetail();
    // The fake endpoint returns Cotton's debug payload even when Denim is selected.
    await page.user.click(await screen.findByTestId("row-stock-item-12"));
    const dialog = await screen.findByRole("dialog", { name: "Inventory Details: Denim Roll" });
    expect(await within(dialog).findByText("Unable to load inventory details.")).toBeInTheDocument();
    expect(within(dialog).queryByText("Inventory Records (2 active / 3 total)")).not.toBeInTheDocument();
  });

  it("says when an item's details cannot load", async () => {
    const page = openDetail((api) => api.get("/api/debug/inventory/:id", respond(500, { message: "down" })));
    await page.user.click(await screen.findByTestId("row-stock-item-12"));
    expect(await screen.findByText("Unable to load inventory details.")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("says when the group has no items and goes back to the summary", async () => {
    const page = renderPage(<OpeningStockDetail />, {
      route: "/opening-stock/7?name=Empty%20group",
      path: "/opening-stock/:groupId",
      api: (api) => api.get(ITEMS_URL, { items: [], grandTotal: null, stockGroup: null }),
    });
    expect(await screen.findByText("No items in this stock group.")).toBeInTheDocument();
    expect(screen.getByText("Empty group - Test Co")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /back/i }));
    expect(page.path()).toBe("/opening-stock");
  });

  it("offers a retry when the group cannot load", async () => {
    const page = openDetail((api) => api.get(ITEMS_URL, respond(500, { message: "down" })));
    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
    page.api.get(ITEMS_URL, OPENING_GROUP_ITEMS);
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("row-stock-item-11")).toBeInTheDocument();
  });
});
