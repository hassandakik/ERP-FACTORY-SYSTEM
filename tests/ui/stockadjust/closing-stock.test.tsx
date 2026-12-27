/**
 * Closing Stock Summary and group detail: balances and totals for the
 * selected period, carrying closing stock forward as opening stock (with the
 * exact request, and hidden from read-only roles), and the load states.
 */
import { format } from "date-fns";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import ClosingStockSummary from "@/pages/ClosingStockSummary";
import ClosingStockDetail from "@/pages/ClosingStockDetail";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { CLOSING_GROUP_ITEMS, CLOSING_SUMMARY } from "./stockPeriodFixtures";

const SUMMARY_URL = "/api/reports/closing-stock-summary";
const ITEMS_URL = "/api/reports/closing-stock-summary/:groupId/items";
const CARRY_URL = "/api/reports/carryforward-closing-stock";

function openSummary(options: RenderPageOptions = {}) {
  return renderPage(<ClosingStockSummary />, {
    route: "/closing-stock-summary",
    ...options,
    api: (api) => {
      api.get(SUMMARY_URL, CLOSING_SUMMARY);
      api.post(CARRY_URL, { message: "Opening stock updated for 2 groups" });
      options.api?.(api);
    },
  });
}

describe("Closing stock summary", () => {
  it("shows today's balances per group and the grand total", async () => {
    const page = openSummary();
    expect(await screen.findByTestId("row-stock-group-5")).toHaveTextContent("Fabrics80.00 BL$ 12.50$ 1,000");
    // Groups without a rate or value leave those cells blank.
    expect(screen.getByTestId("row-stock-group-6")).toHaveTextContent(/^Yarn20\.00 BL$/);
    expect(screen.getByText("Grand Total").parentElement).toHaveTextContent("Grand Total100.00 BL$ 10$ 1,000");

    const today = format(new Date(), "yyyy-MM-dd");
    const [request] = page.api.callsTo("GET", SUMMARY_URL);
    expect(Object.fromEntries(request.query)).toEqual({ fromDate: today, toDate: today });

    await page.user.click(screen.getByTestId("row-stock-group-5"));
    expect(page.path()).toBe("/closing-stock/5?name=Fabrics");
  });

  it("carries closing stock forward as opening stock on the chosen date", async () => {
    const page = openSummary();
    await page.user.click(await screen.findByTestId("button-carryforward-stock"));
    const dialog = await screen.findByRole("dialog", { name: "Set Closing Stock as Opening Stock" });
    expect(dialog).toHaveTextContent("Current Inventory Value:$ 1,000");
    fireEvent.change(within(dialog).getByLabelText("Calculate inventory as of date"), {
      target: { value: "2026-11-30" },
    });
    await page.user.click(within(dialog).getByTestId("button-confirm-carryforward"));

    await waitFor(() => expect(page.sent("POST", CARRY_URL)).toEqual([{ asOfDate: "2026-11-30" }]));
    expect(await screen.findByText("Opening stock updated for 2 groups")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the dialog open with the reason when carrying forward fails", async () => {
    const page = openSummary({ api: (api) => api.post(CARRY_URL, respond(409, { message: "Period closed" })) });
    await page.user.click(await screen.findByTestId("button-carryforward-stock"));
    await page.user.click(await screen.findByTestId("button-confirm-carryforward"));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getByText(/Period closed/)).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await page.user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.sent("POST", CARRY_URL)).toHaveLength(1);
  });

  it.each(["View Only", "Create Only"])("does not offer the carry-forward to %s", async (role) => {
    const page = openSummary({ role });
    expect(await screen.findByTestId("row-stock-group-5")).toBeInTheDocument();
    expect(screen.queryByTestId("button-carryforward-stock")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("hides the carry-forward and says so when there is no closing stock", async () => {
    openSummary({
      api: (api) => api.get(SUMMARY_URL, { stockGroups: [], grandTotal: { quantity: 0, rate: 0, value: 0 } }),
    });
    expect(await screen.findByText("No closing stock data")).toBeInTheDocument();
    expect(screen.queryByTestId("button-carryforward-stock")).toBeNull();
  });

  it("reports a failed load instead of an empty period, and retries", async () => {
    const page = openSummary({ api: (api) => api.get(SUMMARY_URL, respond(500, { message: "down" })) });
    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
    expect(screen.queryByText("No closing stock data")).toBeNull();
    page.api.get(SUMMARY_URL, CLOSING_SUMMARY);
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("row-stock-group-5")).toBeInTheDocument();
  });
});

describe("Closing stock group detail", () => {
  function openDetail(options: RenderPageOptions = {}) {
    return renderPage(<ClosingStockDetail />, {
      route: "/closing-stock/5?name=Fabrics",
      path: "/closing-stock/:groupId",
      ...options,
      api: (api) => {
        api.get(ITEMS_URL, CLOSING_GROUP_ITEMS);
        options.api?.(api);
      },
    });
  }

  it("lists the group's items with their closing balances and the total", async () => {
    const page = openDetail();
    expect(await screen.findByTestId("row-stock-item-11")).toHaveTextContent("[COT]Cotton Bale50.00 BL$ 12$ 600");
    expect(screen.getByTestId("row-stock-item-12")).toHaveTextContent("[DEN]Denim Roll30.00 BL$ 13.50$ 405");
    expect(screen.getByText("Total").parentElement).toHaveTextContent("Total80.00 BL$ 12.56$ 1,005");
    expect(screen.getByRole("heading", { name: "Fabrics" })).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/reports/closing-stock-summary/5/items")).toHaveLength(1);
  });

  it("says when the group has no items", async () => {
    openDetail({ api: (api) => api.get(ITEMS_URL, { items: [], totals: null }) });
    expect(await screen.findByText("No items found in this stock group.")).toBeInTheDocument();
  });

  it("offers a retry when the items cannot load", async () => {
    const page = openDetail({ api: (api) => api.get(ITEMS_URL, respond(500, { message: "down" })) });
    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
    page.api.get(ITEMS_URL, CLOSING_GROUP_ITEMS);
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("row-stock-item-11")).toBeInTheDocument();
  });
});
