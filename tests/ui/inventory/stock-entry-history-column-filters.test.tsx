/**
 * Stock Entry History is server-paged by group, so its column rules are
 * evaluated by the server: picking a facet value sends `headerFilters` with the
 * page-1 group request, facet values come from the same endpoint with the
 * toolbar scope, and the summary cards keep the totals without column rules.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { defined } from "@shared/defined";
import type { RenderedPage } from "../pageHarness";
import { historyPage, openStockEntryHistory, PANTS, SHIRTS, TODAY } from "./stockEntryHistoryPage";

const HISTORY = "/api/factory/bales/stock-entry-history";

async function pickOnly(view: RenderedPage, trigger: string, dialog: string, value: string) {
  await view.user.click(await screen.findByTestId(trigger));
  const picker = await screen.findByRole("dialog", { name: dialog });
  await view.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await view.user.click(await within(picker).findByRole("checkbox", { name: value }));
  await view.user.click(within(picker).getByRole("button", { name: "Apply" }));
}

const chip = (label: string) => screen.getByText(label, { selector: "span" }).parentElement?.textContent ?? "";

describe("Stock Entry History column filters", () => {
  it("sends the product rule before paging and keeps the summary cards", async () => {
    const lite = (groups: (typeof SHIRTS)[]) => groups.map((group) => ({ ...group, bales: [] }));
    const view = openStockEntryHistory({
      api: (api) =>
        api.get(HISTORY, ({ query }) => {
          if (query.get("headerField") === "product") return { values: ["Pants", "Shirts"], nextOffset: null };
          if (query.get("headerFilters")) return historyPage(lite([PANTS]));
          return historyPage(lite([SHIRTS, PANTS]));
        }),
    });
    expect(await screen.findByTestId("row-worker-1")).toBeInTheDocument();
    expect(chip("Bales")).toBe("Bales4");
    for (const field of ["date", "location", "worker", "product", "article"]) {
      expect(screen.getByTestId(`stock-entry-history-filter-${field}`)).toBeInTheDocument();
    }

    await pickOnly(view, "stock-entry-history-filter-product", "Product column filter", "Pants");
    await waitFor(() => {
      const query = view.api
        .callsTo("GET", HISTORY)
        .map((call) => call.query)
        .find((sent) => sent.get("headerFilters") && !sent.get("headerField"));
      const filtered = defined(query, "filtered history read");
      expect(JSON.parse(defined(filtered.get("headerFilters"), "headerFilters"))).toMatchObject({
        filters: { product: { mode: "include", values: ["Pants"] } },
      });
      expect(filtered.get("page")).toBe("1");
      expect(filtered.get("startDate")).toBe(TODAY);
    });
    expect(await screen.findByTestId("stock-entry-history-filtered")).toHaveTextContent("Showing 1 of 2 groups.");
    expect(screen.getByTestId("row-worker-unassigned")).toBeInTheDocument();
    // The cards read the unfiltered totals of the same toolbar scope.
    expect(chip("Bales")).toBe("Bales4");
    const facet = defined(
      view.api.callsTo("GET", HISTORY).find((call) => call.query.get("headerField") === "product"),
      "product facet read"
    );
    expect(facet.query.get("pagination")).toBe("1");
    expect(facet.query.get("headerFilters")).toBeNull();

    await view.user.click(within(screen.getByTestId("stock-entry-history-filtered")).getByRole("button"));
    await waitFor(() => expect(screen.queryByTestId("stock-entry-history-filtered")).toBeNull());
    expect(view.writes()).toEqual([]);
  });
});
