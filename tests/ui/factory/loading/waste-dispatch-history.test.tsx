/**
 * Waste Dispatch, the less common paths: scrolling and filtering past
 * dispatches, reads and saves that fail, cancelled dialogs, and amounts in the
 * viewing currency.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import WasteDispatchOptimized from "@/pages/factory/WasteDispatchOptimized";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { HISTORY, SUMMARY, history, rags, wasteApi, wiperBale, wipers } from "./wasteDispatchFixtures";

/** Observed nodes, so a test decides when one scrolls into view. */
const observed: Array<{ node: Element; show: () => void }> = [];
class ScrollObserver {
  constructor(private readonly callback: (entries: Array<{ isIntersecting: boolean }>) => void) {}
  observe(node: Element) {
    observed.push({ node, show: () => this.callback([{ isIntersecting: true }]) });
  }
  disconnect = vi.fn();
}
beforeEach(() => {
  observed.length = 0;
  vi.stubGlobal("IntersectionObserver", ScrollObserver);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function scrollTo(contains: string) {
  act(() => {
    for (const { node, show } of observed) if (node.outerHTML.includes(contains)) show();
  });
}
const openWaste = ({ api, ...options }: RenderPageOptions = {}) =>
  renderPage(<WasteDispatchOptimized />, {
    appMode: "factory",
    company: { companyType: "factory" },
    route: "/factory/waste-dispatch",
    ...options,
    api: (fake) => {
      wasteApi(fake);
      api?.(fake);
    },
  });
const refused = (message: string) => respond(500, { message });

describe("dispatch history", () => {
  it("loads older dispatches when the end of the list scrolls into view", async () => {
    const page = openWaste({
      api: (api) =>
        api.get(HISTORY, ({ query }) => {
          const second = query.get("page") === "2";
          return {
            ...history,
            items: [{ ...history.items[0], id: second ? 4 : 5, totalBales: second ? 1 : 12 }],
            pagination: { page: second ? 2 : 1, limit: 10, total: 2, totalPages: 2 },
          };
        }),
    });
    expect(await screen.findByTestId("row-dispatch-5")).toHaveTextContent("12 bales");
    expect(screen.queryByTestId("row-dispatch-4")).not.toBeInTheDocument();
    scrollTo("sentinel-history-load-more");
    expect(await screen.findByTestId("row-dispatch-4")).toHaveTextContent("1 bale");
    expect(screen.getByText("All 2 dispatches loaded")).toBeVisible();
    expect(page.api.callsTo("GET", HISTORY)).toHaveLength(2);
  });

  it("shows the bales of every dispatch in the detailed view, once each is near", async () => {
    const bales = "/api/factory/waste-dispatch/history/5/bales";
    const page = openWaste({ api: (api) => api.get(bales, refused("Bales unavailable")) });
    await screen.findByTestId("row-dispatch-5");
    await page.user.click(screen.getByTestId("button-history-detailed"));
    expect(await screen.findByRole("status", { name: "Loading bale details" })).toBeVisible();
    expect(screen.getByText("Monthly clear-out")).toBeVisible();
    expect(page.api.callsTo("GET", bales)).toHaveLength(0);
    scrollTo("row-dispatch-5");
    expect(await screen.findByText("Could not load bale details.")).toBeVisible();
    page.api.get(bales, { bales: [] });
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("No bale details available.")).toBeVisible();
    await page.user.click(screen.getByTestId("button-history-condensed"));
    await waitFor(() => expect(screen.queryByText("No bale details available.")).not.toBeInTheDocument());
  });

  it("says what is missing: nothing in the period, or nothing at all", async () => {
    const none = { items: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 1 }, totals: history.totals };
    const page = openWaste({ api: (api) => api.get(HISTORY, none) });
    expect(await screen.findByText("No dispatches yet.")).toBeVisible();
    await page.user.click(screen.getByRole("button", { name: /all time/i }));
    await page.user.click(await screen.findByText("This Month"));
    expect(await screen.findByText("No dispatches in the selected date range.")).toBeVisible();
    expect(page.api.callsTo("GET", HISTORY).at(-1)?.query.get("startDate")).toBe("2026-06-01");
  });

  it("loads the history again after a failure, and says why a reprint or a delete failed", async () => {
    const page = openWaste({
      api: (api) => {
        api.get(HISTORY, refused("History store offline"));
        api.get("/api/factory/waste-dispatch/history/5/bales", refused("Bales unavailable"));
        api.delete("/api/factory/waste-dispatch/5", respond(409, { message: "Period is locked" }));
      },
    });
    expect(await screen.findByText("History store offline")).toBeVisible();
    page.api.get(HISTORY, history);
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    await page.user.click(await screen.findByTestId("button-reprint-5"));
    expect(await screen.findByText("Bales unavailable")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-delete-dispatch-5"));
    await page.user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-delete-dispatch-5"));
    await page.user.click(await screen.findByTestId("button-confirm-delete-dispatch"));
    await waitFor(() => expect(screen.getByText("Period is locked")).toBeInTheDocument());
    expect(screen.getByTestId("row-dispatch-5")).toBeInTheDocument();
  });
});

describe("waste stock", () => {
  it("offers another try when the stock cannot load, instead of saying there is none", async () => {
    const page = openWaste({ api: (api) => api.get(SUMMARY, refused("Down")) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByText("No matching Garbage or Wiper bales in stock.")).not.toBeInTheDocument();
    wasteApi(page.api);
    await page.user.click(retry);
    expect(await screen.findByText("Wipers")).toBeVisible();
  });

  it("says when the bales of a product cannot be read, opened or picked", async () => {
    const page = openWaste({
      api: (api) => {
        api.get("/api/factory/waste-dispatch/group-bales/:productId", refused("Bales unavailable"));
        api.get("/api/factory/waste-dispatch/select-all", refused("Too many bales"));
      },
    });
    await page.user.click(await screen.findByText("Wipers"));
    expect(await screen.findByText("Could not load bale details.")).toBeVisible();
    await page.user.click(screen.getByText("Wipers"));
    await waitFor(() => expect(screen.queryByText("Could not load bale details.")).not.toBeInTheDocument());
    await page.user.click(screen.getByTestId("checkbox-group-2"));
    expect(await screen.findByText("Bales unavailable")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-select-all-waste"));
    expect(await screen.findByText("Too many bales")).toBeInTheDocument();
    expect(screen.queryByTestId("text-selected-count")).not.toBeInTheDocument();
  });

  it("picks part of a product, then all of it, then none", async () => {
    const page = openWaste();
    await page.user.click(await screen.findByText("Rags"));
    await page.user.click(await screen.findByRole("checkbox", { name: "Select GB-0021" }));
    expect(screen.getByTestId("checkbox-group-2")).toHaveAttribute("data-state", "indeterminate");
    await page.user.click(screen.getByTestId("checkbox-group-2"));
    await waitFor(() => expect(screen.getByTestId("checkbox-group-2")).toHaveAttribute("data-state", "checked"));
    await page.user.click(screen.getByTestId("checkbox-group-2"));
    await waitFor(() => expect(screen.queryByTestId("text-selected-count")).not.toBeInTheDocument());
  });

  it("adds the next products and shows amounts in the viewing currency", async () => {
    const page = openWaste({
      currency: { base: "USD", display: "CFA", rate: 600, selected: "CFA" },
      api: (api) => {
        api.get("/api/factory/waste-dispatch/scan", { bale: wiperBale });
        api.get(SUMMARY, ({ query }) => ({
          groups: query.get("page") === "2" ? [rags] : [wipers],
          pagination: { page: Number(query.get("page")), limit: 25, total: 26, totalPages: 2 },
          totals: { bales: 3, weight: 150.5, cost: 75 },
        }));
      },
    });
    await screen.findByText("Wipers");
    await page.user.type(screen.getByTestId("input-scan-ref"), "{Enter}WP-0001{Enter}");
    expect(await screen.findByTestId("text-total-cost")).toHaveTextContent(/12[\s,.\u202f]?300.* write-off/);
    await page.user.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Rags")).toBeVisible();
    expect(screen.getByText("Wipers")).toBeVisible();
  });

  it("cancels a disposal, and closes the printout without printing", async () => {
    const page = openWaste({
      api: (api) =>
        api.post("/api/factory/waste-dispatch/submit", {
          totalBales: 3,
          dispatch: { dispatchNumber: "WD-0009", dispatchDate: "2026-06-15", notes: null },
        }),
    });
    await screen.findByText("Wipers");
    await page.user.click(screen.getByTestId("button-select-all-waste"));
    await page.user.click(await screen.findByTestId("button-dispatch-waste"));
    await page.user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-dispatch-waste"));
    await page.user.click(await screen.findByTestId("button-confirm-dispatch"));
    const created = await screen.findByRole("dialog", { name: "Waste Dispatch Created" });
    await page.user.click(within(created).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(created).not.toBeInTheDocument());
  });
});
