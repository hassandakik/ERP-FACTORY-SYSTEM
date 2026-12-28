/** Stock Query: paging, recovering a page that no longer exists, clearing filters, and the Factory's own product list. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import StockQuery from "@/pages/StockQuery";
import { renderPage, respond } from "../pageHarness";
import { fill } from "../pageControls";

const URL = "/api/stock-query/directory";
const row = (id: number, name: string) => ({ id, code: `B-${id}`, name, active: true });

describe("stock query", () => {
  it("adds pages, and keeps the loaded rows when a later page no longer exists", async () => {
    let pages = 3;
    const page = renderPage(<StockQuery />, {
      route: "/stock?tab=query",
      api: (api) =>
        api.get(URL, ({ query }) => {
          const number = Number(query.get("page"));
          const data = number > pages ? [] : [row(number, `Item on page ${number}`)];
          return { data, page: number, pageSize: 100, total: pages * 100, totalPages: pages };
        }),
    });
    await screen.findAllByText("Item on page 1");
    const next = () => page.user.click(screen.getByRole("button", { name: "Load more" }));
    await next();
    await screen.findAllByText("Item on page 2");
    expect(screen.getAllByText("Item on page 1").length).toBeGreaterThan(0);
    pages = 1;
    await next();
    expect((await screen.findAllByText("Item on page 1")).length).toBeGreaterThan(0);
  });

  it("clears every column filter at once", async () => {
    const page = renderPage(<StockQuery />, {
      route: "/stock?tab=query",
      api: (api) =>
        api.get(URL, ({ query }) =>
          query.has("headerField")
            ? { values: ["Active", "Inactive"], nextOffset: null }
            : { data: [row(1, "Alpha")], page: 1, pageSize: 100, total: 1, totalPages: 1 }
        ),
    });
    await screen.findAllByText("Alpha");
    await page.user.click(screen.getByTestId("stock-query-toolbar-status"));
    const picker = within(await screen.findByRole("dialog", { name: "Status column filter" }));
    await page.user.click(picker.getByRole("button", { name: "Deselect all" }));
    await page.user.click(picker.getByRole("checkbox", { name: "Active" }));
    await page.user.click(picker.getByRole("button", { name: "Apply" }));
    await page.user.click(await screen.findByRole("button", { name: "Clear all column filters" }));
    const last = () => page.api.callsTo("GET", URL).filter(({ query }) => !query.has("headerField"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Clear all column filters" })).toBeNull());
    expect(last().some(({ query }) => query.has("headerFilters"))).toBe(true);
  });

  it("offers another try when the list cannot load", async () => {
    let up = false;
    const page = renderPage(<StockQuery />, {
      route: "/stock?tab=query",
      api: (api) =>
        api.get(URL, () =>
          up
            ? { data: [row(1, "Alpha")], page: 1, pageSize: 100, total: 1, totalPages: 1 }
            : respond(400, { message: "no" })
        ),
    });
    await screen.findByText("Try again");
    up = true;
    await page.user.click(screen.getByText("Try again"));
    expect((await screen.findAllByText("Alpha")).length).toBeGreaterThan(0);
  });

  it("searches the Factory's products by name, article or code", async () => {
    const page = renderPage(<StockQuery />, {
      route: "/factory/stock-query",
      appMode: "factory",
      api: (api) =>
        api.get("/api/factory/bale-products", [
          { id: 1, code: "P1", name: "Shirts", articleCode: "ART-9", active: true },
          { id: 2, code: "P2", name: "Shoes", articleCode: null, active: false },
        ]),
    });
    await screen.findAllByText("ART-9");
    expect(screen.getAllByText("P2").length).toBeGreaterThan(0);
    fill(screen.getByTestId("input-stock-search"), "art-9");
    await waitFor(() => expect(screen.queryByText("Shoes")).toBeNull());
    expect(screen.getAllByText("Shirts").length).toBeGreaterThan(0);
    fill(screen.getByTestId("input-stock-search"), "nothing like it");
    expect(await screen.findByText("No items match your search")).toBeInTheDocument();
    expect(page.api.callsTo("GET", URL)).toEqual([]);
  });
});
